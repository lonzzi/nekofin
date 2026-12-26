import Foundation

let connections = Int(CommandLine.arguments[1])!
let cache = RangeCache(url: readLine()!, connections: connections, slots: Int(CommandLine.arguments[2])!) {
  print("FAILED")
  fflush(stdout)
}!
cache.open { url in
  print(url ?? "DIRECT")
  fflush(stdout)
}
while readLine() == "stats" {
  cache.stats { stats in
    let data = try! JSONSerialization.data(withJSONObject: stats ?? [:])
    print(String(decoding: data, as: UTF8.self))
    fflush(stdout)
  }
}
cache.close()
Thread.sleep(forTimeInterval: 0.15)
