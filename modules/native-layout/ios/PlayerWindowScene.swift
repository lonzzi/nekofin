#if targetEnvironment(macCatalyst)
import ExpoModulesCore
import UIKit

@MainActor
public protocol PlayerWindowProviding: AnyObject {
  func startPlayer(in window: UIWindow)
}

/// A separate Catalyst scene, with its own toolbar and the library's React runtime.
/// Playback data stays inside the process and is never saved in a scene activity.
@MainActor
public final class PlayerWindowScene: UIResponder, UIWindowSceneDelegate {
  private static let activityType = "NekoFin.Player"
  private static weak var current: PlayerWindowScene?
  private static var pending: (promise: Promise, onClose: () -> Void)?
  private var onClose: (() -> Void)?
  public var window: UIWindow?

  public static var isOpening: Bool { pending != nil }
  static var playerWindow: UIWindow? { current?.window }

  public static func configuration(
    for session: UISceneSession, options: UIScene.ConnectionOptions
  ) -> UISceneConfiguration? {
    guard session.configuration.name == activityType ||
          options.userActivities.contains(where: { $0.activityType == activityType }) else { return nil }
    let config = UISceneConfiguration(name: activityType, sessionRole: session.role)
    config.delegateClass = PlayerWindowScene.self
    return config
  }

  static func open(_ promise: Promise, onClose: @escaping () -> Void) {
    let app = UIApplication.shared
    if let session = playerWindow?.windowScene?.session {
      app.requestSceneSessionActivation(session, userActivity: nil, options: nil)
      promise.resolve()
      return
    }
    guard app.supportsMultipleScenes, pending == nil else {
      promise.reject("ERR_PLAYER_WINDOW", "Cannot open a player window")
      return
    }
    pending = (promise, onClose)
    let activity = NSUserActivity(activityType: activityType)
    activity.isEligibleForHandoff = false
    app.requestSceneSessionActivation(nil, userActivity: activity, options: nil) { error in
      pending?.promise.reject(error)
      pending = nil
    }
  }

  static func close() {
    guard let session = playerWindow?.windowScene?.session else { return }
    UIApplication.shared.requestSceneSessionDestruction(session, options: nil)
  }

  public func scene(
    _ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions
  ) {
    // A restored session has no live playback request.
    guard let request = Self.pending else {
      UIApplication.shared.requestSceneSessionDestruction(session, options: nil)
      return
    }
    guard let scene = scene as? UIWindowScene,
          let provider = UIApplication.shared.delegate as? PlayerWindowProviding else {
      Self.pending = nil
      request.promise.reject("ERR_PLAYER_WINDOW", "Cannot attach the player window")
      UIApplication.shared.requestSceneSessionDestruction(session, options: nil)
      return
    }
    let window = UIWindow(windowScene: scene)
    window.backgroundColor = .black
    self.window = window
    onClose = request.onClose
    Self.current = self
    provider.startPlayer(in: window)
    Self.pending = nil
    request.promise.resolve()
  }

  public func sceneDidDisconnect(_ scene: UIScene) {
    if Self.current === self { Self.current = nil }
    window?.rootViewController = nil
    window = nil
    onClose?()
    onClose = nil
  }
}
#endif
