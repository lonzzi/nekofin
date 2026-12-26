import Foundation
import Network

// Serialize the disk window, URLSession callbacks and mpv reads on one utility queue.
// Only complete, verified 1 MiB blocks enter the ring. Network transfers run concurrently.
final class RangeCache: NSObject, URLSessionDataDelegate, @unchecked Sendable {
  private static let block = 1024 * 1024
  private let queue = DispatchQueue(label: "nekofin.playback-cache", qos: .userInitiated)
  private let path = "/\(UUID().uuidString)/stream"
  private let origin: URL
  private let connections: Int
  private let slots: Int
  private let onFailure: () -> Void
  private var opened: ((String?) -> Void)?
  private var session: URLSession?
  private var listener: NWListener?
  private var clients: [NWConnection] = []
  private var reader: NWConnection?
  private var file: FileHandle?
  private var closed = false
  private var total = 0
  private var validator: String?
  private var stored: [Int]
  private var startBlock = 0
  private var nextBlock = 0
  private var offset = 0
  private var readOffset = 0
  private var last = 0
  private var sending = false

  private final class Transfer {
    let task: URLSessionDataTask
    let first: Int
    let last: Int
    let retry: Bool
    var data = Data()
    var accepted = false
    init(_ task: URLSessionDataTask, _ first: Int, _ last: Int, _ retry: Bool) {
      self.task = task
      self.first = first
      self.last = last
      self.retry = retry
    }
  }
  private var pending: [Int: Transfer] = [:]

  init?(url: String, connections: Int, slots: Int, onFailure: @escaping () -> Void) {
    guard let origin = URL(string: url), ["http", "https"].contains(origin.scheme?.lowercased()),
          (2...16).contains(connections), (16...2048).contains(slots) else { return nil }
    self.origin = origin
    self.connections = connections
    self.slots = slots
    self.stored = Array(repeating: -1, count: slots)
    self.onFailure = onFailure
  }

  func open(_ completion: @escaping (String?) -> Void) {
    queue.async { [self] in
      guard !closed else { completion(nil); return }
      opened = completion
      let configuration = URLSessionConfiguration.ephemeral
      configuration.httpMaximumConnectionsPerHost = connections
      configuration.urlCache = nil
      configuration.httpCookieStorage = nil
      configuration.urlCredentialStorage = nil
      configuration.timeoutIntervalForResource = 20
      let callbacks = OperationQueue()
      callbacks.maxConcurrentOperationCount = 1
      callbacks.underlyingQueue = queue
      session = URLSession(configuration: configuration, delegate: self, delegateQueue: callbacks)
      fetch(-1, retry: false)
      queue.asyncAfter(deadline: .now() + 4) { [weak self] in
        if self?.opened != nil { self?.stop() }
      }
    }
  }

  func close() {
    queue.async { self.stop() }
  }

  // Include out-of-order blocks in disk usage, but only contiguous bytes after the reader
  // contribute to the scrubber. Use the same queue as file and transfer state.
  func stats(_ completion: @escaping ([String: Int]?) -> Void) {
    queue.async { [self] in
      guard !closed, listener != nil else { completion(nil); return }
      func length(_ index: Int) -> Int { min(Self.block, total - index * Self.block) }
      var end = readOffset
      while end < total {
        let index = end / Self.block
        guard stored[index % slots] == index else { break }
        end = index * Self.block + length(index)
      }
      completion([
        "totalBytes": total,
        "readOffset": readOffset,
        "aheadBytes": end - readOffset,
        "cachedBytes": stored.reduce(0) { $0 + ($1 < 0 ? 0 : length($1)) },
        "activeRequests": pending.count,
      ])
    }
  }

  private func stop(failed: Bool = false) {
    guard !closed else { return }
    closed = true
    if failed && opened == nil { onFailure() }
    opened?(nil)
    opened = nil
    listener?.cancel()
    listener = nil
    clients.forEach { $0.cancel() }
    clients.removeAll()
    reader = nil
    session?.invalidateAndCancel()
    session = nil
    pending.removeAll()
    try? file?.close()
    file = nil
  }

  private func fetch(_ index: Int, retry: Bool = true) {
    guard let session else { return }
    let first = index == -1 ? 0 : index * Self.block
    let end = index == -1 ? 0 : first + min(total - first, Self.block) - 1
    var request = URLRequest(url: origin)
    request.setValue("identity", forHTTPHeaderField: "Accept-Encoding")
    request.setValue("bytes=\(first)-\(end)", forHTTPHeaderField: "Range")
    request.setValue(validator, forHTTPHeaderField: "If-Range")
    let task = session.dataTask(with: request)
    task.taskDescription = String(index)
    pending[index] = Transfer(task, first, end, retry)
    task.resume()
  }

  func urlSession(_ session: URLSession, task: URLSessionTask,
                  willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                  completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(nil)
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask,
                  didReceive response: URLResponse,
                  completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
    guard let index = Int(dataTask.taskDescription ?? ""), let part = pending[index],
          part.task === dataTask, let http = response as? HTTPURLResponse, http.statusCode == 206,
          (http.value(forHTTPHeaderField: "Content-Encoding") ?? "identity").lowercased() == "identity",
          let range = http.value(forHTTPHeaderField: "Content-Range")?.lowercased(),
          let length = Int(range.split(separator: "/").last ?? ""), length > part.last,
          range == "bytes \(part.first)-\(part.last)/\(length)",
          http.expectedContentLength == -1 || http.expectedContentLength == part.last - part.first + 1,
          index == -1 || length == total else {
      completionHandler(.cancel)
      return
    }
    let tag = http.value(forHTTPHeaderField: "ETag")
    let version = tag?.hasPrefix("\"") == true ? tag : http.value(forHTTPHeaderField: "Last-Modified")
    if index == -1 {
      total = length
      validator = version
    } else if validator != nil && validator != version {
      completionHandler(.cancel)
      return
    }
    part.accepted = true
    completionHandler(.allow)
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    guard let index = Int(dataTask.taskDescription ?? ""), let part = pending[index],
          part.task === dataTask else { return }
    guard part.data.count + data.count <= part.last - part.first + 1 else {
      part.accepted = false
      dataTask.cancel()
      return
    }
    part.data.append(data)
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    guard !closed, let index = Int(task.taskDescription ?? ""), let part = pending[index],
          part.task === task else { return }
    pending[index] = nil
    guard error == nil, part.accepted, part.data.count == part.last - part.first + 1 else {
      if part.retry { fetch(index, retry: false) } else { stop(failed: true) }
      return
    }
    do {
      if index == -1 {
        try listen()
        return
      }
      let slot = index % slots
      guard let file else { return }
      try file.seek(toOffset: UInt64(slot * Self.block))
      try file.write(contentsOf: part.data)
      stored[slot] = index
      pump()
      sendNext()
    } catch {
      stop(failed: true)
    }
  }

  private func listen() throws {
    let directory = FileManager.default.temporaryDirectory
    let url = directory.appendingPathComponent(UUID().uuidString)
    guard FileManager.default.createFile(atPath: url.path, contents: nil) else { stop(); return }
    file = try FileHandle(forUpdating: url)
    // Only the open handle keeps the file alive, even across a forced process exit.
    try FileManager.default.removeItem(at: url)
    let parameters = NWParameters.tcp
    parameters.requiredLocalEndpoint = .hostPort(host: .ipv4(.loopback), port: .any)
    let server = try NWListener(using: parameters)
    listener = server
    server.stateUpdateHandler = { [weak self] state in
      guard let self, !self.closed else { return }
      switch state {
      case .ready:
        guard let port = self.listener?.port else { self.stop(); return }
        self.opened?("http://127.0.0.1:\(port.rawValue)\(self.path)")
        self.opened = nil
      case .failed: self.stop(failed: true)
      default: break
      }
    }
    server.newConnectionHandler = { [weak self] client in
      guard let self, !self.closed, self.clients.count < 4 else { client.cancel(); return }
      self.clients.append(client)
      client.stateUpdateHandler = { [weak self, weak client] state in
        guard let self, let client else { return }
        switch state {
        case .failed, .cancelled:
          if self.reader === client { self.reader = nil }
          self.clients.removeAll { $0 === client }
          client.cancel()
        default: break
        }
      }
      client.start(queue: self.queue)
      self.receive(client, Data())
      self.queue.asyncAfter(deadline: .now() + 4) { [weak self, weak client] in
        if self?.reader !== client { client?.cancel() }
      }
    }
    server.start(queue: queue)
  }

  private func receive(_ client: NWConnection, _ prefix: Data) {
    client.receive(minimumIncompleteLength: 1, maximumLength: 16384 - prefix.count) {
      [weak self] data, _, done, error in
      guard let self, !self.closed, let data, error == nil else { client.cancel(); return }
      let bytes = prefix + data
      guard let header = String(data: bytes, encoding: .ascii) else { client.cancel(); return }
      if header.contains("\r\n\r\n") {
        self.serve(client, header)
      } else if !done && bytes.count < 16384 {
        self.receive(client, bytes)
      } else {
        client.cancel()
      }
    }
  }

  private func serve(_ client: NWConnection, _ header: String) {
    let lines = header.components(separatedBy: "\r\n")
    let fields = lines[0].split(separator: " ")
    guard fields.count == 3, fields[1] == path, fields[0] == "GET" || fields[0] == "HEAD" else {
      client.cancel()
      return
    }
    let range = lines.first { $0.lowercased().hasPrefix("range:") }
    var start = 0, end = total - 1
    if let range {
      let value = range.dropFirst(6).trimmingCharacters(in: .whitespaces).lowercased()
      let pair = value.dropFirst(6).split(separator: "-", omittingEmptySubsequences: false)
      guard value.hasPrefix("bytes="), pair.count == 2, let first = Int(pair[0]),
            let limit = pair[1].isEmpty ? total - 1 : Int(pair[1]), first <= limit, first < total else {
        let message = "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */\(total)\r\n" +
          "Content-Length: 0\r\nConnection: close\r\n\r\n"
        client.send(content: Data(message.utf8), completion: .contentProcessed { _ in client.cancel() })
        return
      }
      start = first
      end = min(end, limit)
    }
    let status = range == nil ? "200 OK" : "206 Partial Content"
    let partial = range == nil ? "" : "Content-Range: bytes \(start)-\(end)/\(total)\r\n"
    let response = "HTTP/1.1 \(status)\r\nAccept-Ranges: bytes\r\n\(partial)" +
      "Content-Length: \(end - start + 1)\r\nContent-Type: application/octet-stream\r\n" +
      "Cache-Control: no-store\r\nConnection: close\r\n\r\n"
    if fields[0] == "HEAD" {
      client.send(content: Data(response.utf8), completion: .contentProcessed { _ in client.cancel() })
      return
    }
    reader?.cancel()
    reader = client
    offset = start
    readOffset = start
    last = end
    send(client, Data(response.utf8))
  }

  private func pump() {
    while pending.count < connections && nextBlock < startBlock + slots &&
            nextBlock <= (total - 1) / Self.block {
      let index = nextBlock
      nextBlock += 1
      if stored[index % slots] != index && pending[index] == nil { fetch(index) }
    }
  }

  private func send(_ client: NWConnection, _ bytes: Data) {
    sending = true
    client.send(content: bytes, completion: .contentProcessed { [weak self] error in
      guard let self, self.reader === client else { return }
      self.sending = false
      if error == nil { self.readOffset = self.offset }
      if error == nil && self.offset <= self.last {
        self.sendNext()
      } else {
        self.reader = nil
        client.cancel()
      }
    })
  }

  private func sendNext() {
    guard !closed, !sending, let reader, let file else { return }
    let index = offset / Self.block
    if index != startBlock {
      if index < startBlock || index > nextBlock { nextBlock = index }
      startBlock = index
      for (key, part) in pending where key < index || key >= index + slots {
        pending[key] = nil
        part.task.cancel()
      }
    }
    pump()
    let slot = index % slots
    guard stored[slot] == index else { return }
    let inside = offset % Self.block
    let length = min(Self.block - inside, last - offset + 1)
    do {
      try file.seek(toOffset: UInt64(slot * Self.block + inside))
      guard let bytes = try file.read(upToCount: length), bytes.count == length else {
        stop(failed: true)
        return
      }
      offset += length
      send(reader, bytes)
    } catch {
      stop(failed: true)
    }
  }
}
