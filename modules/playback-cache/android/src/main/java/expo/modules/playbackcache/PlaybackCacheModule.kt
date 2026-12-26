package expo.modules.playbackcache

import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.ConcurrentHashMap
import kotlin.concurrent.thread

class PlaybackCacheModule : Module() {
  private val sessions = ConcurrentHashMap<String, RangeCache>()

  override fun definition() = ModuleDefinition {
    Name("PlaybackCache")
    Events("onCacheFailure")

    AsyncFunction("open") { id: String, url: String, connections: Int, size: Int, promise: Promise ->
      val session = RangeCache(requireNotNull(appContext.reactContext).cacheDir, url, connections, size) {
        sendEvent("onCacheFailure", mapOf("id" to id))
      }
      sessions.put(id, session)?.close()
      thread(name = "playback-probe") {
        val address = session.open()
        if (address == null) sessions.remove(id, session)
        promise.resolve(address)
      }
    }

    AsyncFunction("stats") { id: String -> sessions[id]?.stats() }

    AsyncFunction("close") { id: String ->
      sessions.remove(id)?.close()
      Unit
    }

    OnDestroy {
      sessions.values.forEach { it.close() }
      sessions.clear()
    }
  }
}
