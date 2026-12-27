#if targetEnvironment(macCatalyst)
import ExpoModulesCore
import UIKit

/// The player occupies the existing scene. Give its title bar back to the library on exit.
final class PlayerToolbarView: ExpoView, NSToolbarDelegate {
  let onBack = EventDispatcher()
  let onMouseMove = EventDispatcher()
  var videoAspect: Double = 0 { didSet { updateFitItem() } }
  var fitLabel = "" { didSet { updateFitItem() } }
  var restoreLabel = "" { didSet { updateFitItem() } }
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
  private var windowFit: (original: CGRect, video: CGRect)?
  private var lastMotion: TimeInterval = 0
  private lazy var hover = UIHoverGestureRecognizer(target: self, action: #selector(handleHover))
  private lazy var fitItem: NSToolbarItem = {
    let item = NSToolbarItem(itemIdentifier: .init("NekoFin.Player.FitWindow"))
    item.autovalidates = false
    item.target = self
    item.action = #selector(toggleWindowFit)
    return item
  }()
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
    restoreWindowIfFitted()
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

  override func layoutSubviews() {
    super.layoutSubviews()
    if controlsVisible { updateFitItem() }
  }

  private func updateVisibility() {
    guard let bar = scene?.titlebar else { return }
    bar.titleVisibility = controlsVisible ? .visible : .hidden
    playerToolbar.isVisible = controlsVisible
    if controlsVisible { updateFitItem() }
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

  // Preserve manual resizing and moving, and leave full-screen windows alone.
  private var restoreFrame: CGRect? {
    guard let scene, !scene.isFullScreen, let fit = windowFit else { return nil }
    let frame = scene.effectiveGeometry.systemFrame
    guard abs(frame.width - fit.video.width) < 1, abs(frame.height - fit.video.height) < 1 else {
      return nil
    }
    return fit.original.offsetBy(dx: frame.minX - fit.video.minX, dy: frame.minY - fit.video.minY)
  }

  // Fit the window inside its current frame without cropping the picture or the subtitles.
  private var videoFrame: CGRect? {
    guard let scene, !scene.isFullScreen, videoAspect.isFinite, videoAspect > 0 else { return nil }
    let frame = scene.effectiveGeometry.systemFrame
    let width = min(frame.width, frame.height * videoAspect).rounded()
    let height = min(frame.height, frame.width / videoAspect).rounded()
    guard width > 0, height > 0, width != frame.width || height != frame.height else { return nil }
    return CGRect(
      x: (frame.midX - width / 2).rounded(), y: (frame.midY - height / 2).rounded(),
      width: width, height: height
    )
  }

  private func updateFitItem() {
    let restore = restoreFrame != nil
    let label = restore ? restoreLabel : fitLabel
    if fitItem.label != label || fitItem.image == nil {
      fitItem.label = label
      fitItem.toolTip = label
      let symbol = restore ? "arrow.uturn.backward" : "rectangle.arrowtriangle.2.outward"
      fitItem.image = UIImage(systemName: symbol)
    }
    fitItem.isEnabled = restore || videoFrame != nil
  }

  @objc private func toggleWindowFit() {
    guard let scene, controlsVisible else { return }
    if restoreFrame != nil {
      restoreWindowIfFitted()
    } else if let target = videoFrame {
      windowFit = (scene.effectiveGeometry.systemFrame, target)
      scene.requestGeometryUpdate(.Mac(systemFrame: target))
    }
  }

  private func restoreWindowIfFitted() {
    if let restoreFrame {
      scene?.requestGeometryUpdate(.Mac(systemFrame: restoreFrame))
    }
    windowFit = nil
  }

  @objc private func goBack() {
    if controlsVisible { onBack([:]) }
  }

  func toolbarDefaultItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
    [backItem.itemIdentifier, .flexibleSpace, fitItem.itemIdentifier]
  }

  func toolbarAllowedItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
    toolbarDefaultItemIdentifiers(toolbar)
  }

  func toolbar(
    _ toolbar: NSToolbar, itemForItemIdentifier identifier: NSToolbarItem.Identifier,
    willBeInsertedIntoToolbar flag: Bool
  ) -> NSToolbarItem? {
    if identifier == backItem.itemIdentifier { return backItem }
    if identifier == fitItem.itemIdentifier { return fitItem }
    return nil
  }
}
#endif
