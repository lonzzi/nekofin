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

public class NativeLayoutModule: Module {
  public func definition() -> ModuleDefinition {
    Name("NativeLayout")

    OnCreate {
      ViewModifierRegistry.register("nekofinEmbeddedNavigationBar") { _, _, _ in
        EmbeddedNavigationBarModifier()
      }
    }

    #if targetEnvironment(macCatalyst)
    View(PlayerToolbarView.self) {
      Events("onBack", "onMouseMove")
      Prop("videoAspect") { (view: PlayerToolbarView, aspect: Double) in
        view.videoAspect = aspect
      }
      Prop("fitLabel") { (view: PlayerToolbarView, label: String) in
        view.fitLabel = label
      }
      Prop("restoreLabel") { (view: PlayerToolbarView, label: String) in
        view.restoreLabel = label
      }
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
