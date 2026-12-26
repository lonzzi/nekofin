import ExpoModulesCore
import Foundation

public final class PlaybackCacheModule: Module {
  private let registry = DispatchQueue(label: "nekofin.playback-cache.registry")
  private var sessions: [String: RangeCache] = [:]

  public func definition() -> ModuleDefinition {
    Name("PlaybackCache")
    Events("onCacheFailure")

    AsyncFunction("open") { [self] (id: String, url: String, connections: Int, size: Int, promise: Promise) in
      self.registry.async {
        guard let cache = RangeCache(url: url, connections: connections, slots: size, onFailure: { [weak self] in
          self?.sendEvent("onCacheFailure", ["id": id])
        }) else { promise.resolve(nil); return }
        self.sessions.updateValue(cache, forKey: id)?.close()
        cache.open { address in
          if address == nil {
            self.registry.async {
              if self.sessions[id] === cache { self.sessions[id] = nil }
            }
          }
          promise.resolve(address)
        }
      }
    }

    AsyncFunction("stats") { (id: String, promise: Promise) in
      self.registry.async {
        guard let cache = self.sessions[id] else { promise.resolve(nil); return }
        cache.stats { stats in promise.resolve(stats) }
      }
    }

    AsyncFunction("close") { (id: String) in
      self.registry.async { self.sessions.removeValue(forKey: id)?.close() }
    }

    OnDestroy {
      self.registry.sync {
        self.sessions.values.forEach { $0.close() }
        self.sessions.removeAll()
      }
    }
  }
}
