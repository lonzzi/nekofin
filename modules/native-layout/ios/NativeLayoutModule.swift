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
final class PlayerInspectorProps: ExpoSwiftUI.ViewProps {
  @Field var isPresented = false
  let onDismiss = EventDispatcher()
}

/// The inspector belongs to a transparent host above the video. Only this host
/// gets a trailing column, so opening a panel never resizes the player.
struct PlayerInspector: ExpoSwiftUI.View {
  @ObservedObject var props: PlayerInspectorProps
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  init(props: PlayerInspectorProps) {
    self.props = props
  }

  var body: some View {
    if #available(macCatalyst 17.0, *) {
      GeometryReader { proxy in
        let width = min(proxy.size.width, 460, max(340, proxy.size.width * 0.48))
        // Keep the system inspector and navigation controller alive. Presenting
        // a new split controller for every click stalls rendering on Catalyst.
        Color.clear
          .inspector(isPresented: .constant(true)) {
            Children().inspectorColumnWidth(width)
          }
          .environment(\.horizontalSizeClass, .regular)
          .frame(width: proxy.size.width)
          .frame(width: width, alignment: .trailing)
          // Leave the window's draggable title bar above the inspector. The
          // system removes its safe area when the window enters full screen.
          .clipShape(.rect(topLeadingRadius: proxy.safeAreaInsets.top > 0 ? 18 : 0))
          .padding(.top, -min(10, proxy.safeAreaInsets.top))
          .contentShape(Rectangle())
          .offset(x: props.isPresented ? 0 : width)
          .animation(reduceMotion ? nil : .easeOut(duration: 0.16), value: props.isPresented)
          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .trailing)
          .overlay(alignment: .leading) {
            Color.clear
              .frame(width: proxy.size.width - width)
              .contentShape(Rectangle())
              .onTapGesture { props.onDismiss() }
              .accessibilityHidden(true)
          }
          .accessibilityHidden(!props.isPresented)
          .allowsHitTesting(props.isPresented)
      }
    } else {
      Color.clear
    }
  }
}

private struct DismissInspectorModifier: ViewModifier {
  func body(content: Content) -> some View {
    content.keyboardShortcut(.cancelAction)
  }
}

private struct ToolbarEntry: Record {
  @Field var title = ""
  @Field var subtitle = ""
  @Field var symbol = ""
  @Field var imageUri = ""
  @Field var action = -1
  @Field var selected = false
  @Field var disabled = false
  @Field var inline = false
  @Field var children: [ToolbarEntry] = []

  var icon: UIImage? {
    if !symbol.isEmpty { return UIImage(systemName: symbol) }
    guard !imageUri.isEmpty, let url = URL(string: imageUri), url.isFileURL,
      let bitmap = UIImage(contentsOfFile: url.path)?.cgImage else { return nil }
    // Keep the avatar inside the circular system menu button.
    return UIImage(cgImage: bitmap, scale: CGFloat(bitmap.width) / 24, orientation: .up)
      .withRenderingMode(.alwaysOriginal)
  }
}

/// One focused navigation header supplies both sides of the window toolbar.
final class LibraryToolbarView: ExpoView {
  let onSelectAction = EventDispatcher()
  let onSearchText = EventDispatcher()
  private weak var owner: WindowToolbar?
  private let identifier = UUID().uuidString
  var pageTitle = "" { didSet { owner?.update() } }
  fileprivate var leading: [ToolbarEntry] = [] { didSet { updateItems() } }
  fileprivate var trailing: [ToolbarEntry] = [] { didSet { updateItems() } }
  private(set) var items: [NSToolbarItem] = []
  var progressLabel: String? { didSet { updateItems() } }
  private lazy var progressItem: NSUIViewToolbarItem = {
    let spinner = UIActivityIndicatorView(style: .medium)
    spinner.startAnimating()
    return NSUIViewToolbarItem(itemIdentifier: .init("Progress." + identifier), uiView: spinner)
  }()
  private var searchPlaceholder: String?
  private lazy var search = UISearchTextField()
  private lazy var searchItem: NSUIViewToolbarItem = {
    // The toolbar already supplies the background around the text field.
    search.borderStyle = .none
    search.backgroundColor = .clear
    search.clearButtonMode = .whileEditing
    search.addTarget(self, action: #selector(searchChanged), for: .editingChanged)
    search.widthAnchor.constraint(equalToConstant: 240).isActive = true
    search.sizeToFit()
    return NSUIViewToolbarItem(itemIdentifier: .init("Search." + identifier), uiView: search)
  }()

  override func didMoveToWindow() {
    super.didMoveToWindow()
    let toolbar = (window?.rootViewController?.viewIfLoaded as? WindowViewport)?.toolbar
    guard toolbar !== owner else { return }
    if owner?.library === self { owner?.library = nil }
    owner = toolbar
    toolbar?.library = self
  }

  func setSearchPlaceholder(_ value: String?) {
    searchPlaceholder = value
    if let value { search.placeholder = value }
    updateItems()
  }

  func setSearchText(_ text: String) {
    if search.text != text { search.text = text }
  }

  @objc private func searchChanged() {
    onSearchText(["text": search.text ?? ""])
  }

  private func updateItems() {
    let commands = (leading + trailing).enumerated().map { index, entry -> NSToolbarItem in
      let menu = entry.action < 0
      let id = NSToolbarItem.Identifier("\(identifier).\(index).\(menu)")
      let item = items.first { $0.itemIdentifier == id }
        ?? (menu ? NSMenuToolbarItem(itemIdentifier: id) : NSToolbarItem(itemIdentifier: id))
      item.autovalidates = false
      item.isNavigational = index < leading.count
      item.label = entry.title
      item.toolTip = entry.title
      item.image = entry.icon
      item.isEnabled = !entry.disabled
      if let menuItem = item as? NSMenuToolbarItem {
        menuItem.showsIndicator = false
        menuItem.itemMenu = UIMenu(children: entry.children.map(menuElement))
      } else {
        item.tag = entry.action
        item.target = self
        item.action = #selector(selectItem(_:))
      }
      return item
    }
    items = commands
    if let progressLabel {
      progressItem.label = progressLabel
      progressItem.toolTip = progressLabel
      items.append(progressItem)
    }
    if searchPlaceholder != nil { items.append(searchItem) }
    owner?.update()
  }

  var itemIdentifiers: [NSToolbarItem.Identifier] {
    var ids = items.map(\.itemIdentifier)
    ids.insert(.flexibleSpace, at: leading.count)
    return ids
  }

  @objc private func selectItem(_ sender: NSToolbarItem) {
    onSelectAction(["index": sender.tag])
  }

  private func menuElement(_ entry: ToolbarEntry) -> UIMenuElement {
    if entry.action < 0 {
      return UIMenu(title: entry.title, image: entry.icon, options: entry.inline ? .displayInline : [],
                    children: entry.children.map(menuElement))
    }
    let action = UIAction(title: entry.title, image: entry.icon, attributes: entry.disabled ? .disabled : [],
                          state: entry.selected ? .on : .off) { [weak self] _ in
      self?.onSelectAction(["index": entry.action])
    }
    if !entry.subtitle.isEmpty { action.subtitle = entry.subtitle }
    return action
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
      #if targetEnvironment(macCatalyst)
      ViewModifierRegistry.register("nekofinDismissInspector") { _, _, _ in
        DismissInspectorModifier()
      }
      #endif
      ViewModifierRegistry.register("nekofinEmbeddedNavigationBar") { _, _, _ in
        EmbeddedNavigationBarModifier()
      }
    }

    #if targetEnvironment(macCatalyst)
    Events("onPlayerWindowClosed")

    AsyncFunction("openPlayerWindow") { [weak self] (promise: Promise) in
      MainActor.assumeIsolated {
        PlayerWindowScene.open(promise) { [weak self] in
          self?.sendEvent("onPlayerWindowClosed")
        }
      }
    }.runOnQueue(.main)

    AsyncFunction("closePlayerWindow") {
      MainActor.assumeIsolated { PlayerWindowScene.close() }
    }.runOnQueue(.main)

    View(LibraryToolbarView.self) {
      Events("onSelectAction", "onSearchText")
      Prop("pageTitle") { (view: LibraryToolbarView, title: String) in
        view.pageTitle = title
      }
      Prop("leading") { (view: LibraryToolbarView, entries: [ToolbarEntry]) in
        view.leading = entries
      }
      Prop("trailing") { (view: LibraryToolbarView, entries: [ToolbarEntry]) in
        view.trailing = entries
      }
      Prop("progressLabel") { (view: LibraryToolbarView, label: String?) in
        view.progressLabel = label
      }
      Prop("searchPlaceholder") { (view: LibraryToolbarView, placeholder: String?) in
        view.setSearchPlaceholder(placeholder)
      }
      Prop("searchText") { (view: LibraryToolbarView, text: String?) in
        if let text { view.setSearchText(text) }
      }
    }

    View(CarouselLayerView.self) {
      Prop("part") { (view: CarouselLayerView, part: CarouselPart) in
        view.part = part
      }
      Prop("headerHeight") { (view: CarouselLayerView, height: CGFloat) in
        view.headerHeight = height
      }
      Prop("heightRatio") { (view: CarouselLayerView, ratio: CGFloat) in
        view.heightRatio = ratio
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

    View(PlayerEpisodeList.self)
    View(PlayerInspector.self)

    View(PlayerToolbarView.self) {
      Events("onBack", "onMouseMove", "onMenuTracking")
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

    AsyncFunction("togglePlayerFullScreen") { [weak self] in
      MainActor.assumeIsolated {
        let window = PlayerWindowScene.playerWindow
          ?? self?.appContext?.utilities?.currentViewController()?.viewIfLoaded?.window
        window?.togglePlayerFullScreen()
      }
    }.runOnQueue(.main)

    View(PlayerFullScreenButton.self) {
      Prop("enterLabel") { (view: PlayerFullScreenButton, label: String) in
        view.enterLabel = label
      }
      Prop("exitLabel") { (view: PlayerFullScreenButton, label: String) in
        view.exitLabel = label
      }
    }

    View(PlayerKeyCommandsView.self) {
      Events("onPlayerCommand")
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

  override var canBecomeFirstResponder: Bool { true }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil { becomeFirstResponder() }
  }

  override var keyCommands: [UIKeyCommand]? {
    [" ", UIKeyCommand.inputLeftArrow, UIKeyCommand.inputRightArrow].map {
      let command = UIKeyCommand(input: $0, modifierFlags: [], action: #selector(handleKey(_:)))
      command.wantsPriorityOverSystemBehavior = true
      return command
    }
  }

  @objc private func handleKey(_ command: UIKeyCommand) {
    switch command.input {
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
