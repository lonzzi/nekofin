#if targetEnvironment(macCatalyst)
import ExpoModulesCore
import UIKit

/// The window owns its toolbar for the whole scene lifetime. Removing the bar,
/// hiding it or changing its style moves the standard window buttons on macOS.
@MainActor
final class WindowToolbar: NSObject, NSToolbarDelegate {
  private weak var scene: UIWindowScene?
  // AppKit synchronizes items between toolbars with the same identifier. Hiding
  // the player controls must never remove actions from a different window.
  private let toolbar = NSToolbar(identifier: .init("NekoFin.Window." + UUID().uuidString))
  private var libraryTitle: String?
  weak var library: LibraryToolbarView? { didSet { update() } }
  weak var player: PlayerToolbarView? {
    didSet {
      if oldValue == nil, player != nil { libraryTitle = scene?.title }
      update()
    }
  }

  func attach(to scene: UIWindowScene?) {
    guard self.scene !== scene else { return }
    if let bar = self.scene?.titlebar, bar.toolbar === toolbar { bar.toolbar = nil }
    self.scene = scene
    guard let scene, let bar = scene.titlebar else { return }
    libraryTitle = scene.title
    toolbar.displayMode = .iconOnly
    toolbar.delegate = self
    bar.toolbarStyle = .unified
    bar.separatorStyle = .none
    bar.autoHidesToolbarInFullScreen = true
    bar.titleVisibility = .hidden
    bar.toolbar = toolbar
    update()
  }

  func update() {
    guard let scene else { return }
    let page = library?.pageTitle ?? ""
    let title = player?.playerTitle ?? (page.isEmpty ? libraryTitle : page)
    let visibility: UITitlebarTitleVisibility = player == nil && !page.isEmpty ? .visible : .hidden
    if scene.titlebar?.titleVisibility != visibility { scene.titlebar?.titleVisibility = visibility }
    if scene.title != title { scene.title = title }
    let items = toolbarDefaultItemIdentifiers(toolbar)
    guard toolbar.items.map(\.itemIdentifier) != items else { return }
    if #available(macCatalyst 18.0, *) {
      toolbar.itemIdentifiers = items
    } else {
      // Keep the flexible space in place even when no page actions are visible.
      for (index, item) in toolbar.items.enumerated().reversed() where item.itemIdentifier != .flexibleSpace {
        toolbar.removeItem(at: index)
      }
      for (index, id) in items.enumerated() where id != .flexibleSpace {
        toolbar.insertItem(withItemIdentifier: id, at: index)
      }
    }
  }

  func toolbarDefaultItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
    if let player {
      return player.controlsVisible ? [player.backItem.itemIdentifier, .flexibleSpace] : [.flexibleSpace]
    }
    return library?.itemIdentifiers ?? [.flexibleSpace]
  }

  func toolbarAllowedItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
    toolbarDefaultItemIdentifiers(toolbar)
  }

  func toolbar(
    _ toolbar: NSToolbar, itemForItemIdentifier identifier: NSToolbarItem.Identifier,
    willBeInsertedIntoToolbar flag: Bool
  ) -> NSToolbarItem? {
    if let player, player.backItem.itemIdentifier == identifier { return player.backItem }
    return library?.items.first { $0.itemIdentifier == identifier }
  }
}

final class PlayerToolbarView: ExpoView {
  let onBack = EventDispatcher()
  let onMouseMove = EventDispatcher()
  let onMenuTracking = EventDispatcher()

  // Catalyst presents UIButton menus via AppKit. Its public tracking notifications
  // cover both primary clicks and keyboard dismissal, unlike context menu callbacks.
  private static let menuOpened = Notification.Name("NSMenuDidBeginTrackingNotification")
  private static let menuClosed = Notification.Name("NSMenuDidEndTrackingNotification")
  private var trackingMenu = false

  var playerTitle = "" { didSet { if playerTitle != oldValue { owner?.update() } } }
  var backLabel = "" {
    didSet {
      backItem.label = backLabel
      backItem.toolTip = backLabel
    }
  }
  var controlsVisible = false { didSet { if controlsVisible != oldValue { owner?.update() } } }

  private weak var owner: WindowToolbar?
  private var previousAppearance: UIUserInterfaceStyle = .unspecified
  private var lastMotion: TimeInterval = 0
  private lazy var hover = UIHoverGestureRecognizer(target: self, action: #selector(handleHover))
  fileprivate lazy var backItem: NSToolbarItem = {
    let item = NSToolbarItem(itemIdentifier: .init("NekoFin.Player.Back"))
    item.image = UIImage(systemName: "chevron.backward")
    item.isNavigational = true
    item.target = self
    item.action = #selector(goBack)
    return item
  }()

  override func didMoveToWindow() {
    super.didMoveToWindow()
    let toolbar = (window?.rootViewController?.viewIfLoaded as? WindowViewport)?.toolbar
    guard toolbar !== owner else { return }
    let center = NotificationCenter.default
    center.removeObserver(self, name: Self.menuOpened, object: nil)
    center.removeObserver(self, name: Self.menuClosed, object: nil)
    if trackingMenu {
      trackingMenu = false
      onMenuTracking(["active": false])
    }
    if let previousWindow = hover.view {
      previousWindow.removeGestureRecognizer(hover)
      previousWindow.overrideUserInterfaceStyle = previousAppearance
    }
    if owner?.player === self { owner?.player = nil }
    owner = toolbar
    guard let window, let toolbar else { return }
    previousAppearance = window.overrideUserInterfaceStyle
    window.overrideUserInterfaceStyle = .dark
    window.addGestureRecognizer(hover)
    center.addObserver(self, selector: #selector(menuTrackingChanged), name: Self.menuOpened, object: nil)
    center.addObserver(self, selector: #selector(menuTrackingChanged), name: Self.menuClosed, object: nil)
    toolbar.player = self
  }

  @objc private func menuTrackingChanged(_ notification: Notification) {
    let active = notification.name == Self.menuOpened
    guard active != trackingMenu, !active || (controlsVisible && window?.isKeyWindow == true) else { return }
    trackingMenu = active
    onMenuTracking(["active": active])
  }

  // A click begins a hover on Catalyst. Let the tap handler own that event.
  @objc private func handleHover() {
    guard !trackingMenu, hover.state == .changed else { return }
    let now = ProcessInfo.processInfo.systemUptime
    guard now - lastMotion >= 0.4 else { return }
    lastMotion = now
    onMouseMove([:])
  }

  @objc private func goBack() {
    if controlsVisible { onBack([:]) }
  }
}

/// Use the window's real full-screen state, including changes made via the green
/// window button or the system menu. The video aspect ratio is independent.
final class PlayerFullScreenButton: ExpoView {
  private let button = UIButton(type: .system)
  var enterLabel = "" { didSet { updateButton() } }
  var exitLabel = "" { didSet { updateButton() } }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    button.tintColor = .white
    button.accessibilityIdentifier = "player-fullscreen-button"
    button.setPreferredSymbolConfiguration(.init(pointSize: 21, weight: .medium), forImageIn: .normal)
    button.addTarget(self, action: #selector(toggle), for: .primaryActionTriggered)
    addSubview(button)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    button.frame = bounds
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    let center = NotificationCenter.default
    for name in ["NSWindowDidEnterFullScreenNotification", "NSWindowDidExitFullScreenNotification"] {
      center.removeObserver(self, name: .init(name), object: nil)
      if window != nil {
        center.addObserver(self, selector: #selector(updateButton), name: .init(name), object: nil)
      }
    }
    updateButton()
  }

  @objc private func updateButton() {
    let full = window?.windowScene?.isFullScreen == true
    let name = full ? "arrow.down.right.and.arrow.up.left" : "arrow.up.left.and.arrow.down.right"
    button.setImage(UIImage(systemName: name), for: .normal)
    button.accessibilityLabel = full ? exitLabel : enterLabel
  }

  @objc private func toggle() {
    window?.togglePlayerFullScreen()
  }
}

extension UIWindow {
  func togglePlayerFullScreen() {
    guard isKeyWindow, (rootViewController?.viewIfLoaded as? WindowViewport)?.toolbar.player != nil else { return }
    let action = NSSelectorFromString("toggleFullScreen:")

    // Catalyst exposes the scene's status but only AppKit owns the window action.
    guard let appClass = NSClassFromString("NSApplication") as? NSObject.Type,
          let app = appClass.perform(NSSelectorFromString("sharedApplication"))?.takeUnretainedValue() as? NSObject,
          let target = app.perform(NSSelectorFromString("keyWindow"))?.takeUnretainedValue() as? NSObject,
          target.responds(to: action) else { return }
    target.perform(action, with: nil)
  }
}
#endif
