import ExpoModulesCore
import ExpoUI
import SwiftUI
import UIKit

/// The embedded UIKit stack owns the detail toolbar; the split owns the sidebar.
private struct EmbeddedNavigationBarModifier: ViewModifier {
  func body(content: Content) -> some View {
    content.toolbar(.hidden, for: .navigationBar)
  }
}

#if targetEnvironment(macCatalyst)
private struct LibraryMenuEntry: Record {
  @Field var title = ""
  @Field var subtitle = ""
  @Field var action = -1
  @Field var selected = false
  @Field var disabled = false
  @Field var inline = false
  @Field var children: [LibraryMenuEntry] = []
}

/// Give AppKit ownership of the buttons and the draggable region between them.
/// Keep the UIKit navigation bars and safe areas intact on pushed screens.
private final class LibraryToolbarView: ExpoView, NSToolbarDelegate {
  let onSelectAction = EventDispatcher()
  let onToggleSidebar = EventDispatcher()
  private weak var scene: UIWindowScene?
  let account = NSMenuToolbarItem(itemIdentifier: .init("NekoFin.Library.Account"))
  let sidebar = NSToolbarItem(itemIdentifier: .init("NekoFin.Library.Sidebar"))
  private lazy var toolbar: NSToolbar = {
    let toolbar = NSToolbar(identifier: .init("NekoFin.Library"))
    toolbar.displayMode = .iconOnly
    toolbar.delegate = self
    sidebar.image = UIImage(systemName: "sidebar.left")
    sidebar.isNavigational = true
    sidebar.target = self
    sidebar.action = #selector(toggleLibrarySidebar)
    account.autovalidates = false
    account.showsIndicator = false
    return toolbar
  }()

  override func didMoveToWindow() {
    super.didMoveToWindow()
    guard scene !== window?.windowScene else { return }
    if let bar = scene?.titlebar, bar.toolbar === toolbar {
      bar.toolbar = nil
    }
    scene = window?.windowScene
    guard let bar = scene?.titlebar else { return }
    bar.titleVisibility = .hidden
    bar.separatorStyle = .none
    bar.toolbarStyle = .unified
    bar.toolbar = toolbar
  }

  @objc private func toggleLibrarySidebar() {
    onToggleSidebar([:])
  }

  func setAvatar(_ uri: String) {
    // The existing avatar module provides a circular, locally cached PNG.
    if let url = URL(string: uri), url.isFileURL, let image = UIImage(contentsOfFile: url.path),
      let bitmap = image.cgImage {
      account.image = UIImage(cgImage: bitmap, scale: CGFloat(bitmap.width) / 30, orientation: .up)
        .withRenderingMode(.alwaysOriginal)
    } else {
      let symbol = UIImage.SymbolConfiguration(pointSize: 26)
      account.image = UIImage(systemName: "person.crop.circle", withConfiguration: symbol)
    }
  }

  func menuElement(_ entry: LibraryMenuEntry) -> UIMenuElement {
    if entry.action < 0 {
      return UIMenu(title: entry.title, options: entry.inline ? .displayInline : [],
                    children: entry.children.map(menuElement))
    }
    let action = UIAction(title: entry.title, attributes: entry.disabled ? .disabled : [],
                          state: entry.selected ? .on : .off) { [weak self] _ in
      self?.onSelectAction(["index": entry.action])
    }
    if !entry.subtitle.isEmpty { action.subtitle = entry.subtitle }
    return action
  }

  func toolbarDefaultItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
    [sidebar.itemIdentifier, .flexibleSpace, account.itemIdentifier]
  }

  func toolbarAllowedItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
    toolbarDefaultItemIdentifiers(toolbar)
  }

  func toolbar(
    _ toolbar: NSToolbar, itemForItemIdentifier identifier: NSToolbarItem.Identifier,
    willBeInsertedIntoToolbar flag: Bool
  ) -> NSToolbarItem? {
    switch identifier {
    case sidebar.itemIdentifier: return sidebar
    case account.itemIdentifier: return account
    default: return nil
    }
  }
}

private final class WindowGradientView: ExpoView {
  override class var layerClass: AnyClass { CAGradientLayer.self }
}
#endif

public class NativeLayoutModule: Module {
  public func definition() -> ModuleDefinition {
    Name("NativeLayout")

    OnCreate {
      ViewModifierRegistry.register("nekofinEmbeddedNavigationBar") { _, _, _ in
        EmbeddedNavigationBarModifier()
      }
    }

    #if targetEnvironment(macCatalyst)
    View(LibraryToolbarView.self) {
      Events("onSelectAction", "onToggleSidebar")
      Prop("sidebarLabel") { (view: LibraryToolbarView, label: String) in
        view.sidebar.label = label
        view.sidebar.toolTip = label
      }
      Prop("accountLabel") { (view: LibraryToolbarView, label: String) in
        view.account.label = label
        view.account.toolTip = label
      }
      Prop("avatarUri") { (view: LibraryToolbarView, uri: String) in
        view.setAvatar(uri)
      }
      Prop("disabled") { (view: LibraryToolbarView, disabled: Bool) in
        view.account.isEnabled = !disabled
      }
      Prop("entries") { (view: LibraryToolbarView, entries: [LibraryMenuEntry]) in
        view.account.itemMenu = UIMenu(children: entries.map(view.menuElement))
      }
    }

    View(CarouselLayerView.self) {
      Prop("part") { (view: CarouselLayerView, part: CarouselPart) in
        view.part = part
      }
      Prop("headerHeight") { (view: CarouselLayerView, height: CGFloat) in
        view.headerHeight = height
      }
      Prop("imageAspect") { (view: CarouselLayerView, aspect: CGFloat) in
        view.imageAspect = aspect
      }
    }

    View(WindowGradientView.self) {
      Prop("colors") { (view: WindowGradientView, colors: [UIColor]) in
        (view.layer as? CAGradientLayer)?.colors = colors.map { $0.cgColor }
      }
      Prop("locations") { (view: WindowGradientView, locations: [CGFloat]?) in
        (view.layer as? CAGradientLayer)?.locations = locations?.map { NSNumber(value: Double($0)) }
      }
    }

    View(PlayerPanelList.self)

    View(PlayerToolbarView.self) {
      Events("onBack", "onMouseMove")
      Prop("playerTitle") { (view: PlayerToolbarView, title: String) in
        view.playerTitle = title
      }
      Prop("backLabel") { (view: PlayerToolbarView, label: String) in
        view.backLabel = label
      }
      Prop("controlsVisible") { (view: PlayerToolbarView, visible: Bool) in
        view.controlsVisible = visible
      }
    }

    View(PlayerKeyCommandsView.self) {
      Events("onPlayerCommand")
      Prop("panelOpen") { (view: PlayerKeyCommandsView, open: Bool) in
        view.panelOpen = open
      }
    }
    #endif

    View(TabSidebarView.self) {
      Events("onServerSelected")
      Prop("servers") { (view: TabSidebarView, servers: [SidebarServer]) in
        view.servers = servers
      }
      Prop("serversTitle") { (view: TabSidebarView, title: String) in
        view.serversTitle = title
      }
      Prop("selectedServerId") { (view: TabSidebarView, id: String) in
        view.selectedServerId = id
      }
    }
  }
}

#if targetEnvironment(macCatalyst)
/// Keep shortcuts local to the active player so text fields retain their normal bindings.
final class PlayerKeyCommandsView: ExpoView {
  let onPlayerCommand = EventDispatcher()
  var panelOpen = false

  override var canBecomeFirstResponder: Bool { true }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil { becomeFirstResponder() }
  }

  override var keyCommands: [UIKeyCommand]? {
    let keys = panelOpen
      ? [UIKeyCommand.inputEscape]
      : [" ", UIKeyCommand.inputLeftArrow, UIKeyCommand.inputRightArrow]
    return keys.map {
      let command = UIKeyCommand(input: $0, modifierFlags: [], action: #selector(handleKey(_:)))
      command.wantsPriorityOverSystemBehavior = true
      return command
    }
  }

  @objc private func handleKey(_ command: UIKeyCommand) {
    switch command.input {
    case UIKeyCommand.inputEscape: onPlayerCommand(["action": "dismiss"])
    case " ": onPlayerCommand(["action": "toggle"])
    case UIKeyCommand.inputLeftArrow: onPlayerCommand(["action": "backward"])
    case UIKeyCommand.inputRightArrow: onPlayerCommand(["action": "forward"])
    default: break
    }
  }
}
#endif

struct SidebarServer: Record {
  @Field var id = ""
  @Field var name = ""
  @Field var type = ""
  @Field var avatarUri = ""
}

/// The existing router owns UITabBarController. UIKit owns its tab/sidebar transition;
/// this view only supplies the sidebar's public header and footer configurations.
final class TabSidebarView: ExpoView {
  let onServerSelected = EventDispatcher()
  var servers: [SidebarServer] = [] { didSet { invalidateContent() } }
  var serversTitle = "" { didSet { invalidateContent() } }
  var selectedServerId = "" { didSet { invalidateContent() } }
  private weak var tabs: UITabBarController?
  private var needsContentUpdate = true

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil { invalidateContent() }
  }

  override func didAddSubview(_ subview: UIView) {
    super.didAddSubview(subview)
    invalidateContent()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    updateSidebar()
  }

  private func invalidateContent() {
    needsContentUpdate = true
    setNeedsLayout()
    // The native tabs controller attaches after Fabric mounts the wrapper's children.
    DispatchQueue.main.async { [weak self] in self?.updateSidebar() }
  }

  private func findTabs(in view: UIView) -> UITabBarController? {
    if let controller = view.next as? UITabBarController { return controller }
    for child in view.subviews {
      if let controller = findTabs(in: child) { return controller }
    }
    return nil
  }

  private func updateSidebar() {
    guard #available(iOS 18.0, *), window != nil,
          let controller = tabs ?? findTabs(in: self) else { return }
    if tabs !== controller {
      tabs = controller
      needsContentUpdate = true
    }
    guard needsContentUpdate else { return }
    needsContentUpdate = false
    controller.sidebar.preferredLayout = .overlap
    controller.sidebar.headerContentConfiguration = UIHostingConfiguration {
      Text("NekoFin")
        .font(.largeTitle.bold())
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 8)
    }
    controller.sidebar.footerContentConfiguration = servers.isEmpty ? nil : UIHostingConfiguration {
      SidebarServerShortcuts(servers: servers, selectedID: selectedServerId, title: serversTitle) { [weak self] id in
        self?.onServerSelected(["id": id])
      }
    }
  }
}

private struct SidebarServerShortcuts: View {
  let servers: [SidebarServer]
  let selectedID: String
  let title: String
  let select: (String) -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(title)
        .font(.subheadline.weight(.semibold))
        .foregroundStyle(.secondary)
        .padding(.top, 20)
        .padding(.bottom, 8)
      ForEach(servers, id: \.id) { server in
        Button {
          select(server.id)
        } label: {
          HStack(spacing: 12) {
            avatar(server)
              .frame(width: 28, height: 28)
            Text(server.name)
              .lineLimit(1)
              .foregroundStyle(.primary)
            Spacer(minLength: 0)
            if server.id == selectedID {
              Image(systemName: "checkmark")
                .font(.footnote.weight(.semibold))
            }
          }
          .padding(.vertical, 10)
          .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(server.id == selectedID ? .isSelected : [])
      }
    }
  }

  @ViewBuilder private func avatar(_ server: SidebarServer) -> some View {
    if let url = URL(string: server.avatarUri), url.isFileURL,
       let image = UIImage(contentsOfFile: url.path) {
      Image(uiImage: image).resizable().scaledToFill().clipShape(Circle())
    } else {
      Image(systemName: "externaldrive")
        .foregroundStyle(server.type == "emby" ? Color.green : Color.purple)
    }
  }
}
