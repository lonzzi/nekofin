#if targetEnvironment(macCatalyst)
import UIKit

/// Keep text and artwork at their original scale during live window resize.
/// Clip the React surface to the new bounds until the drag settles. When an
/// edge grows past the rendered content, lay out a small extra area ahead.
public final class WindowViewport: UIView {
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

  public override func layoutSubviews() {
    super.layoutSubviews()
    let size = bounds.size
    guard size.width > 0, size.height > 0, size != lastSize else { return }
    let previous = lastSize
    lastSize = size
    settle?.cancel()
    settle = nil

    let scene = window?.windowScene
    // Keep video controls aligned to the picture. Fullscreen transitions,
    // zoom and the player's fit-to-video command also need exact bounds.
    let margin = CGSize(width: 160, height: 100)
    if previous == .zero || surface.bounds.isEmpty || scene?.isFullScreen == true
      || scene?.titlebar?.toolbar?.delegate is PlayerToolbarView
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
#endif
