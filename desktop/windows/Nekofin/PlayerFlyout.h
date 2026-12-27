#pragma once

#include "WindowShell.h"
#include <winrt/Microsoft.UI.Xaml.Input.h>
#include <winrt/Windows.System.h>
#include <optional>

namespace winrt::Nekofin {
namespace rn = Microsoft::ReactNative;

// Match the measured Fabric button in a transparent XAML island. Keep the
// island hidden outside the lifetime of a menu so mpv and Fabric receive input.
class MenuFlyoutHost {
  ui::WindowId const &m_owner;
  xaml::Hosting::DesktopWindowXamlSource m_source{nullptr};
  controls::Border m_anchor{nullptr};
  xaml::Style m_style{nullptr};
  bool m_dark{};
  controls::MenuFlyout m_menu{nullptr};
  xaml::Media::CompositionTarget::Rendering_revoker m_frame;
  std::string m_selected;
  std::optional<rn::ReactPromise<std::string>> m_reply;
  HWND m_previousFocus{};

  void ApplyTheme(bool dark) {
    if (m_style && m_dark == dark) return;
    auto root = m_source.Content().as<controls::Grid>();
    root.RequestedTheme(dark ? xaml::ElementTheme::Dark : xaml::ElementTheme::Light);
    // The island cannot sample acrylic from the Fabric or mpv surface below it.
    auto background = xaml::Media::SolidColorBrush(
        dark ? Color{248, 29, 30, 36} : Color{250, 250, 250, 252});
    root.Resources().Insert(box_value(L"MenuFlyoutPresenterBackground"), background);
    auto style = xaml::Markup::XamlReader::Load(LR"(
      <Style xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
             TargetType="MenuFlyoutPresenter">
        <Setter Property="CornerRadius" Value="14"/>
        <Setter Property="MinWidth" Value="132"/>
        <Setter Property="Padding" Value="3,4"/>
      </Style>)").as<xaml::Style>();
    style.Setters().Append(xaml::Setter(controls::Control::BackgroundProperty(), background));
    style.Setters().Append(xaml::Setter(controls::Control::BorderBrushProperty(),
        xaml::Media::SolidColorBrush(dark ? Color{36, 255, 255, 255} : Color{28, 0, 0, 0})));
    m_style = style;
    m_dark = dark;
  }

  void Initialize() {
    xaml::Hosting::DesktopWindowXamlSource source;
    source.Initialize(m_owner);
    controls::Grid root;
    m_anchor = controls::Border();
    m_anchor.IsTabStop(true);
    m_anchor.UseSystemFocusVisuals(false);
    // Keep focus on the invisible anchor until the user starts navigating.
    // From that point WinUI handles the focused item and all submenus.
    m_anchor.KeyDown([this](auto const &, xaml::Input::KeyRoutedEventArgs const &args) {
      if (!m_menu || !m_menu.IsOpen()) return;
      using Key = Windows::System::VirtualKey;
      const auto key = args.Key();
      if (key == Key::Escape) {
        args.Handled(true);
        Hide();
        return;
      }
      bool reverse = key == Key::Up || key == Key::End;
      if (!reverse && key != Key::Down && key != Key::Home && key != Key::Tab) return;
      auto items = m_menu.Items();
      auto count = items.Size();
      for (uint32_t i = 0; i < count; ++i) {
        auto item = items.GetAt(reverse ? count - 1 - i : i);
        if (item.IsEnabled() && !item.try_as<controls::MenuFlyoutSeparator>() &&
            item.Focus(xaml::FocusState::Keyboard)) {
          args.Handled(true);
          break;
        }
      }
    });
    m_anchor.HorizontalAlignment(xaml::HorizontalAlignment::Left);
    m_anchor.VerticalAlignment(xaml::VerticalAlignment::Top);
    root.Children().Append(m_anchor);
    source.Content(root);
    m_source = source;
    auto window = AppWindow::GetFromWindowId(m_owner);
    window.Changed([this](auto const &, auto const &args) {
      if (args.DidSizeChange() || args.DidPositionChange()) Hide();
    });
    window.Destroying([this](auto const &, auto const &) {
      m_previousFocus = nullptr;
      Finish();
      m_anchor = nullptr;
      m_style = nullptr;
      if (m_source) m_source.Close();
      m_source = nullptr;
    });
  }

  void Append(Windows::Foundation::Collections::IVector<controls::MenuFlyoutItemBase> const &items,
              rn::JSValueArray const &actions) {
    for (auto const &action : actions) {
      if (action["separator"].AsBoolean()) {
        items.Append(controls::MenuFlyoutSeparator());
        if (!action["title"].TryGetString()) continue;
      }
      auto title = to_hstring(action["title"].AsString());
      auto const &children = action["subactions"].AsArray();
      bool enabled = !action["attributes"]["disabled"].AsBoolean();
      if (!children.empty()) {
        controls::MenuFlyoutSubItem parent;
        parent.Text(title);
        parent.IsEnabled(enabled);
        Append(parent.Items(), children);
        items.Append(parent);
        continue;
      }

      controls::MenuFlyoutItem item{nullptr};
      if (action["state"].TryGetString()) {
        controls::ToggleMenuFlyoutItem toggle;
        toggle.IsChecked(action["state"].AsString() == "on");
        item = toggle;
      } else {
        item = controls::MenuFlyoutItem();
      }
      item.Text(title);
      item.IsEnabled(enabled);
      if (action["subtitle"].TryGetString())
        item.KeyboardAcceleratorTextOverride(to_hstring(action["subtitle"].AsString()));
      if (action["glyph"].TryGetString()) {
        controls::FontIcon icon;
        icon.Glyph(to_hstring(action["glyph"].AsString()));
        item.Icon(icon);
      }
      item.Click([this, id = action["id"].AsString()](auto const &, auto const &) {
        m_selected = id;
      });
      items.Append(item);
    }
  }

  void Finish(bool failed = false) {
    if (!m_reply) return;
    auto reply = *m_reply;
    m_reply.reset();
    m_frame.revoke();
    m_menu = nullptr;
    if (m_source) m_source.SiteBridge().Hide();
    if (IsWindow(m_previousFocus) && GetActiveWindow() == ui::GetWindowFromWindowId(m_owner))
      SetFocus(m_previousFocus);
    if (failed) reply.Reject("WinUI menu unavailable");
    else reply.Resolve(m_selected);
  }

 public:
  explicit MenuFlyoutHost(ui::WindowId const &owner) : m_owner(owner) {}

  void Hide() {
    if (m_menu && m_menu.IsOpen()) m_menu.Hide();
    else Finish();
  }

  void Show(rn::JSValueArray const &actions, double x, double y, double width, double height,
            bool below, bool dark,
            rn::ReactPromise<std::string> const &reply) {
    if (m_menu || actions.empty()) {
      reply.Resolve("");
      return;
    }
    m_reply.emplace(reply);
    m_selected.clear();
    m_previousFocus = GetFocus();
    if (!m_source) Initialize();
    ApplyTheme(dark);
    auto size = AppWindow::GetFromWindowId(m_owner).ClientSize();
    auto bridge = m_source.SiteBridge();
    bridge.MoveAndResize({0, 0, size.Width, size.Height});
    m_anchor.Margin({x, y, 0, 0});
    m_anchor.Width(width);
    m_anchor.Height(height);
    controls::MenuFlyout menu;
    Append(menu.Items(), actions);
    menu.MenuFlyoutPresenterStyle(m_style);
    menu.ShowMode(controls::Primitives::FlyoutShowMode::Transient);
    using Placement = controls::Primitives::FlyoutPlacementMode;
    menu.Placement(below ? Placement::BottomEdgeAlignedRight : Placement::TopEdgeAlignedRight);
    menu.ShouldConstrainToRootBounds(true);
    menu.Closed([this](auto const &, auto const &) { Finish(); });
    m_menu = menu;
    bridge.Show();
    bridge.MoveInZOrderAtTop();
    // Wait for the island's first layout. Showing the menu while the
    // XamlRoot is still hidden causes WinUI to dismiss it immediately.
    m_frame = xaml::Media::CompositionTarget::Rendering(auto_revoke, [this](auto const &, auto const &) {
      m_frame.revoke();
      if (!m_menu) return;
      try {
        m_anchor.UpdateLayout();
        auto root = m_anchor.XamlRoot();
        m_anchor.Focus(xaml::FocusState::Pointer);
        m_menu.XamlRoot(root);
        m_menu.ShowAt(m_anchor);
        TestLog("WinUI menu opened");
      } catch (hresult_error const &error) {
        Failed(error);
      }
    });
  }

  void Failed(hresult_error const &error) {
    TestLog("WinUI menu failed " + std::to_string(error.code().value));
    Finish(true);
  }
};

inline MenuFlyoutHost mainMenu{mainId}, playerMenu{playerId};
inline MenuFlyoutHost &MenuFor(bool player) { return player ? playerMenu : mainMenu; }

REACT_MODULE(NekofinMenuFlyout)
struct NekofinMenuFlyout {
  rn::ReactDispatcher dispatcher;
  REACT_INIT(Initialize)
  void Initialize(rn::ReactContext const &context) noexcept {
    dispatcher = context.UIDispatcher();
  }
  REACT_METHOD(Show, L"show")
  void Show(rn::JSValueArray actions, double x, double y, double width, double height,
            bool below, bool dark, bool player,
            rn::ReactPromise<std::string> reply) noexcept {
    dispatcher.Post([actions = std::move(actions), x, y, width, height, below, dark, player, reply] {
      try {
        MenuFor(player).Show(actions, x, y, width, height, below, dark, reply);
      } catch (hresult_error const &error) {
        MenuFor(player).Failed(error);
      }
    });
  }
  REACT_METHOD(Hide, L"hide")
  void Hide(bool player) noexcept {
    dispatcher.Post([player] { MenuFor(player).Hide(); });
  }
};
}  // namespace winrt::Nekofin
