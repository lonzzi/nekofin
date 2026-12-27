#if targetEnvironment(macCatalyst)
import ExpoModulesCore
import UIKit

/// Keep text and cards at their original scale during live window resize.
/// Clip the React surface to the new bounds until the drag settles. When an
/// edge grows past the rendered content, lay out a small extra area ahead.
public final class WindowViewport: UIView {
  fileprivate let carouselLayers = NSHashTable<CarouselLayerView>.weakObjects()
  fileprivate var isBuffered: Bool { surface.bounds.size != bounds.size }
  let toolbar = WindowToolbar()
  private let surface: UIView
  private var settle: DispatchWorkItem?
  private var lastSize = CGSize.zero

  public init(surface: UIView) {
    self.surface = surface
    super.init(frame: surface.frame)
    clipsToBounds = true
    surface.autoresizingMask = []
    addSubview(surface)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

  public override func didMoveToWindow() {
    super.didMoveToWindow()
    toolbar.attach(to: window?.windowScene)
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    let size = bounds.size
    guard size.width > 0, size.height > 0, size != lastSize else { return }
    defer {
      for layer in carouselLayers.allObjects { layer.fitToWindow() }
    }
    let previous = lastSize
    lastSize = size
    settle?.cancel()
    settle = nil

    let scene = window?.windowScene
    // Keep the player, zoom and fullscreen transitions at their exact bounds.
    let margin = CGSize(width: 160, height: 100)
    if previous == .zero || surface.bounds.isEmpty || scene?.isFullScreen == true
      || toolbar.player != nil
      || abs(size.width - previous.width) > margin.width
      || abs(size.height - previous.height) > margin.height {
      surface.frame = bounds
      return
    }

    var extent = surface.bounds.size
    if size.width > extent.width { extent.width = size.width + margin.width }
    if size.height > extent.height { extent.height = size.height + margin.height }
    if extent != surface.bounds.size { surface.frame = CGRect(origin: .zero, size: extent) }

    guard extent != size else { return }
    let work = DispatchWorkItem { [weak self] in
      guard let self else { return }
      self.surface.frame = self.bounds
      self.settle = nil
    }
    settle = work
    DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(100), execute: work)
  }
}

/// Keep the artwork independent of React's buffered layout. Move the header's
/// lower edge together with its caption and the rows below it. The overscroll
/// area already extends above the window, so the top stays covered.
enum CarouselPart: String, Enumerable {
  case body, artwork, pagination
}

final class CarouselLayerView: ExpoView {
  private weak var viewport: WindowViewport?
  var part: CarouselPart = .artwork { didSet { setNeedsLayout() } }
  var headerHeight: CGFloat = 0 { didSet { setNeedsLayout() } }
  var heightRatio: CGFloat? { didSet { setNeedsLayout() } }
  var imageAspect: CGFloat = 16.0 / 9.0 { didSet { setNeedsLayout() } }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    viewport?.carouselLayers.remove(self)
    viewport = window?.rootViewController?.view as? WindowViewport
    viewport?.carouselLayers.add(self)
    setNeedsLayout()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    fitToWindow()
  }

  func fitToWindow() {
    guard !bounds.isEmpty else { return }
    let size = bounds.size
    let height = part == .body ? headerHeight : size.height
    var visible = CGSize(width: size.width, height: height)
    if let viewport, viewport.isBuffered {
      let left = convert(CGPoint.zero, to: viewport).x
      let width = viewport.bounds.width - left
      if width > 0 { visible.width = width }
      if let heightRatio {
        // Don't expose space above the image while waiting for a larger React surface.
        visible.height = min(height, (viewport.bounds.height * heightRatio).rounded())
      }
    }
    let dx = (visible.width - size.width) / 2
    let dy = visible.height - height
    switch part {
    case .body:
      layer.sublayerTransform = CATransform3DMakeTranslation(0, dy, 0)
    case .pagination:
      layer.sublayerTransform = CATransform3DMakeTranslation(dx, 0, 0)
    case .artwork:
      // The child contains the complete image. Cover the visible rectangle
      // without stretching it, even when it becomes narrower than the source.
      guard imageAspect > 0, let canvas = subviews.first, !canvas.bounds.isEmpty else { return }
      let fitted = min(canvas.bounds.width, canvas.bounds.height * imageAspect)
      let scale = max(visible.width, visible.height * imageAspect) / fitted
      let center = CATransform3DMakeTranslation(dx, -dy / 2, 0)
      layer.sublayerTransform = CATransform3DScale(center, scale, scale, 1)
    }
  }
}
#endif
