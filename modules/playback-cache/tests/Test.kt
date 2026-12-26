package expo.modules.playbackcache

import java.io.File

fun main(args: Array<String>) {
  val server = RangeCache(File(System.getProperty("java.io.tmpdir")), readLine()!!, args[0].toInt(), args[1].toInt()) {
    println("FAILED")
  }
  println(server.open() ?: "DIRECT")
  while (readLine() == "stats") {
    println(server.stats()?.entries?.joinToString(",", "{", "}") { "\"${it.key}\":${it.value}" })
  }
  server.close()
  kotlin.system.exitProcess(0)
}
