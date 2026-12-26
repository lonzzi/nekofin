package expo.modules.playbackcache

import java.io.Closeable
import java.io.File
import java.io.IOException
import java.io.RandomAccessFile
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import okhttp3.Call
import okhttp3.Callback
import okhttp3.Dispatcher
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response

private const val BLOCK = 1024 * 1024
private val contentRange = Regex("""bytes (\d+)-(\d+)/(\d+)""", RegexOption.IGNORE_CASE)
private val requestedRange = Regex("""bytes=(\d+)-(\d*)""", RegexOption.IGNORE_CASE)

/** One authenticated origin, one mpv reader, and a rotating file of 1 MiB slots. */
internal class RangeCache(
  private val directory: File,
  url: String,
  private val connections: Int,
  private val slots: Int,
  private val onFailure: () -> Unit,
) : Closeable {
  init {
    require(connections in 2..16 && slots in 16..2048)
  }

  private val request = Request.Builder().url(url).header("Accept-Encoding", "identity").build()
  private val client = OkHttpClient.Builder()
    .dispatcher(Dispatcher().apply { maxRequestsPerHost = connections })
    .protocols(listOf(Protocol.HTTP_1_1))
    .followRedirects(false)
    .callTimeout(20, TimeUnit.SECONDS)
    .build()
  private val path = "/${UUID.randomUUID()}/stream"
  private val lock = Object()
  private val sockets = mutableSetOf<Socket>()
  private val pending = mutableMapOf<Long, Call>()
  private val stored = LongArray(slots) { -1L }
  private var startBlock = 0L
  private var nextBlock = 0L
  private var total = 0L
  private var readOffset = 0L
  private var validator: String? = null
  private var file: RandomAccessFile? = null
  private var listener: ServerSocket? = null
  private var reader: Socket? = null
  private var closed = false
  private val handlers = Executors.newFixedThreadPool(4)

  private fun rangeCall(start: Long, end: Long): Call {
    val builder = request.newBuilder().header("Range", "bytes=$start-$end")
    validator?.let { builder.header("If-Range", it) }
    return client.newCall(builder.build())
  }

  // Never consume an unrestricted 200 response, including for a failed If-Range.
  private fun readRange(response: Response, start: Long, end: Long): ByteArray {
    val match = contentRange.matchEntire(response.header("Content-Range").orEmpty())
    val size = match?.groupValues?.get(3)?.toLongOrNull()
    val count = end - start + 1
    val body = response.body
    if (response.code != 206 || body == null || size == null || size <= end ||
      match.groupValues[1].toLongOrNull() != start || match.groupValues[2].toLongOrNull() != end ||
      (total != 0L && total != size) || body.contentLength() !in listOf(-1L, count) ||
      !response.header("Content-Encoding", "identity").equals("identity", true)
    ) throw IOException("Invalid range response")
    val tag = response.header("ETag")?.takeUnless { it.startsWith("W/") }
      ?: response.header("Last-Modified")
    if (total == 0L) {
      total = size
      validator = tag
    } else if (validator != null && tag != validator) throw IOException("Source changed")
    val bytes = body.source().readByteArray(count)
    if (!body.source().exhausted()) throw IOException("Oversized range")
    return bytes
  }

  // Called once on a background thread. No listening socket until the probe succeeds.
  fun open(): String? = try {
    val probe = rangeCall(0, 0)
    probe.timeout().timeout(4, TimeUnit.SECONDS)
    synchronized(lock) {
      check(!closed)
      pending[-1] = probe
    }
    probe.execute().use { readRange(it, 0, 0) }
    synchronized(lock) {
      check(!closed)
      pending.clear()
      val temp = File.createTempFile("playback-", ".tmp", directory)
      file = RandomAccessFile(temp, "rw")
      // The descriptor owns the file, including if the process is killed during playback.
      check(temp.delete())
      val server = ServerSocket(0, 4, InetAddress.getByName("127.0.0.1"))
      listener = server
      Thread({ accept(server) }, "playback-cache").start()
      "http://127.0.0.1:${server.localPort}$path"
    }
  } catch (_: Exception) {
    close()
    null
  }

  private fun accept(server: ServerSocket) {
    try {
      while (!server.isClosed) {
        val socket = server.accept()
        synchronized(lock) {
          if (closed || sockets.size >= 4) socket.close()
          else {
            sockets.add(socket)
            handlers.execute {
              try {
                socket.use { serve(it) }
              } catch (_: IOException) {
                // mpv drops the current connection when seeking.
              } finally {
                synchronized(lock) {
                  sockets.remove(socket)
                  if (reader === socket) reader = null
                }
              }
            }
          }
        }
      }
    } catch (_: IOException) {
      if (!server.isClosed) fail()
    }
  }

  private fun serve(socket: Socket) {
    socket.soTimeout = 4000
    val input = socket.getInputStream().buffered()
    val header = StringBuilder()
    while (!header.endsWith("\r\n\r\n")) {
      val byte = input.read()
      if (byte < 0 || header.length >= 16384) return
      header.append(byte.toChar())
    }
    val lines = header.toString().split("\r\n")
    val parts = lines.first().split(' ')
    if (parts.size != 3 || parts[1] != path || parts[0] !in listOf("GET", "HEAD")) return
    val range = lines.firstOrNull { it.startsWith("Range:", true) }?.substringAfter(':')?.trim()
    val match = range?.let { requestedRange.matchEntire(it) }
    var offset = if (range == null) 0L else match?.groupValues?.get(1)?.toLongOrNull() ?: -1L
    val end = minOf(match?.groupValues?.get(2)?.toLongOrNull() ?: total - 1, total - 1)
    val output = socket.getOutputStream()
    if (offset !in 0..end) {
      output.write(("HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */$total\r\n" +
        "Content-Length: 0\r\nConnection: close\r\n\r\n").toByteArray())
      return
    }
    val status = if (range == null) "200 OK" else "206 Partial Content"
    val partial = if (range == null) "" else "Content-Range: bytes $offset-$end/$total\r\n"
    output.write(("HTTP/1.1 $status\r\nAccept-Ranges: bytes\r\n$partial" +
      "Content-Length: ${end - offset + 1}\r\nContent-Type: application/octet-stream\r\n" +
      "Cache-Control: no-store\r\nConnection: close\r\n\r\n").toByteArray())
    if (parts[0] == "HEAD") return
    synchronized(lock) {
      if (closed) return
      reader?.close()
      reader = socket
      readOffset = offset
      lock.notifyAll()
    }
    while (offset <= end) {
      val block = offset / BLOCK
      val inside = (offset % BLOCK).toInt()
      val length = minOf((BLOCK - inside).toLong(), end - offset + 1).toInt()
      val bytes = synchronized(lock) {
        if (reader !== socket || closed) return
        advance(block)
        val slot = (block % slots).toInt()
        while (!closed && reader === socket && stored[slot] != block) lock.wait()
        if (reader !== socket || closed) return
        try {
          file!!.seek(slot.toLong() * BLOCK + inside)
          ByteArray(length).also { file!!.readFully(it) }
        } catch (_: IOException) {
          fail()
          return
        }
      }
      output.write(bytes)
      offset += length
      synchronized(lock) {
        if (reader === socket) readOffset = offset
      }
    }
  }

  // A later block may arrive first. Count it as resident, but never draw across a hole.
  fun stats(): Map<String, Double>? = synchronized(lock) {
    if (closed || listener == null) return null
    fun length(index: Long) = minOf(BLOCK.toLong(), total - index * BLOCK)
    var end = readOffset
    while (end < total) {
      val index = end / BLOCK
      if (stored[(index % slots).toInt()] != index) break
      end = index * BLOCK + length(index)
    }
    mapOf(
      "totalBytes" to total.toDouble(),
      "readOffset" to readOffset.toDouble(),
      "aheadBytes" to (end - readOffset).toDouble(),
      "cachedBytes" to stored.sumOf { if (it >= 0) length(it) else 0L }.toDouble(),
      "activeRequests" to pending.size.toDouble(),
    )
  }

  // All window state and file I/O are protected by lock. Network I/O never holds it.
  private fun advance(block: Long) {
    if (block != startBlock) {
      if (block < startBlock || block > nextBlock) nextBlock = block
      startBlock = block
      for (index in pending.keys.toList()) {
        if (index !in block until block + slots) pending.remove(index)?.cancel()
      }
    }
    pump()
  }

  private fun pump() {
    while (!closed && pending.size < connections && nextBlock < startBlock + slots &&
      nextBlock <= (total - 1) / BLOCK) {
      val index = nextBlock++
      if (stored[(index % slots).toInt()] != index && !pending.containsKey(index)) fetch(index)
    }
  }

  private fun fetch(index: Long, retry: Boolean = true) {
    val start = index * BLOCK
    val end = start + minOf(total - start, BLOCK.toLong()) - 1
    val call = rangeCall(start, end)
    pending[index] = call
    call.enqueue(object : Callback {
      override fun onFailure(call: Call, e: IOException) = finish(null)
      override fun onResponse(call: Call, response: Response) {
        finish(runCatching { response.use { readRange(it, start, end) } }.getOrNull())
      }

      private fun finish(bytes: ByteArray?) {
        synchronized(lock) {
          if (closed || pending[index] !== call) return
          pending.remove(index)
          if (bytes == null) {
            if (retry) fetch(index, false) else fail()
            return
          }
          val slot = (index % slots).toInt()
          try {
            file!!.seek(slot.toLong() * BLOCK)
            file!!.write(bytes)
          } catch (_: IOException) {
            fail()
            return
          }
          stored[slot] = index
          lock.notifyAll()
          pump()
        }
      }
    })
  }

  private fun fail() {
    synchronized(lock) {
      if (closed) return
      onFailure()
      close()
    }
  }

  override fun close() {
    synchronized(lock) {
      if (closed) return
      closed = true
      pending.values.forEach { it.cancel() }
      pending.clear()
      lock.notifyAll()
      runCatching { listener?.close() }
      sockets.forEach { runCatching { it.close() } }
      handlers.shutdown()
      runCatching { file?.close() }
      client.connectionPool.evictAll()
    }
  }
}
