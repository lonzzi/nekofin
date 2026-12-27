#if targetEnvironment(macCatalyst)
import ExpoModulesCore
import UIKit

/// The player occupies the existing scene. Give its title bar back to the library on exit.
final class PlayerToolbarView: ExpoView, NSToolbarDelegate {
  let onBack = EventDispatcher()
  let onMouseMove = EventDispatcher()
  var playerTitle = "" { didSet { scene?.title = playerTitle } }
  var backLabel = "" {
    didSet {
      backItem.label = backLabel
      backItem.toolTip = backLabel
    }
  }
  var controlsVisible = false { didSet { updateVisibility() } }

  private weak var scene: UIWindowScene?
  private var restoreTitlebar: (() -> Void)?
  private var lastMotion: TimeInterval = 0
  private lazy var hover = UIHoverGestureRecognizer(target: self, action: #selector(handleHover))
  private lazy var backItem: NSToolbarItem = {
    let item = NSToolbarItem(itemIdentifier: .init("NekoFin.Player.Back"))
    item.image = UIImage(systemName: "chevron.backward")
    item.isNavigational = true
    item.target = self
    item.action = #selector(goBack)
    return item
  }()
  private lazy var playerToolbar: NSToolbar = {
    let toolbar = NSToolbar(identifier: .init("NekoFin.Player"))
    toolbar.displayMode = .iconOnly
    toolbar.delegate = self
    return toolbar
  }()

  override func didMoveToWindow() {
    super.didMoveToWindow()
    guard window?.windowScene !== scene else { return }
    hover.view?.removeGestureRecognizer(hover)
    restoreTitlebar?()
    restoreTitlebar = nil
    scene = window?.windowScene
    guard let window, let scene, let bar = scene.titlebar else { return }

    let appearance = window.overrideUserInterfaceStyle
    let title = scene.title
    let visibility = bar.titleVisibility
    let style = bar.toolbarStyle
    let separator = bar.separatorStyle
    let autoHide = bar.autoHidesToolbarInFullScreen
    let toolbar = bar.toolbar
    restoreTitlebar = { [weak scene, weak window] in
      window?.overrideUserInterfaceStyle = appearance
      guard let scene, let bar = scene.titlebar else { return }
      scene.title = title
      bar.toolbar = toolbar
      bar.titleVisibility = visibility
      bar.toolbarStyle = style
      bar.separatorStyle = separator
      bar.autoHidesToolbarInFullScreen = autoHide
    }

    window.addGestureRecognizer(hover)
    window.overrideUserInterfaceStyle = .dark
    scene.title = playerTitle
    bar.toolbarStyle = .unifiedCompact
    bar.separatorStyle = .none
    bar.autoHidesToolbarInFullScreen = true
    bar.toolbar = playerToolbar
    updateVisibility()
  }

  private func updateVisibility() {
    guard let bar = scene?.titlebar else { return }
    bar.titleVisibility = controlsVisible ? .visible : .hidden
    playerToolbar.isVisible = controlsVisible
  }

  // Observe movement only while this player is mounted, without enabling pointer events app-wide.
  @objc private func handleHover() {
    // A click also begins a hover on Catalyst. Let the tap handler own that event.
    guard hover.state == .changed else { return }
    let now = ProcessInfo.processInfo.systemUptime
    guard now - lastMotion >= 0.4 else { return }
    lastMotion = now
    onMouseMove([:])
  }

  @objc private func goBack() {
    if controlsVisible { onBack([:]) }
  }

  func toolbarDefaultItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
    [backItem.itemIdentifier, .flexibleSpace]
  }

  func toolbarAllowedItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
    toolbarDefaultItemIdentifiers(toolbar)
  }

  func toolbar(
    _ toolbar: NSToolbar, itemForItemIdentifier identifier: NSToolbarItem.Identifier,
    willBeInsertedIntoToolbar flag: Bool
  ) -> NSToolbarItem? {
    if identifier == backItem.itemIdentifier { return backItem }
    return nil
  }
}
#endif
