#pragma once

#include "NativeModules.h"
#include "Nekofin.h"
#include "TestServer.h"
#include <winrt/Microsoft.UI.Xaml.h>
#include <winrt/Microsoft.UI.Xaml.Automation.h>
#include <winrt/Microsoft.UI.Xaml.Controls.h>
#include <winrt/Microsoft.UI.Xaml.Controls.Primitives.h>
#include <winrt/Microsoft.UI.Xaml.Hosting.h>
#include <winrt/Microsoft.UI.Xaml.Media.h>
#include <winrt/Microsoft.UI.Xaml.Media.Imaging.h>
#include <winrt/Microsoft.UI.Xaml.Markup.h>
#include <winrt/Microsoft.ReactNative.Xaml.h>
#include <winrt/Windows.UI.h>
#include <winrt/Windows.UI.Text.h>

namespace winrt::Nekofin {
namespace ui = Microsoft::UI;
namespace xaml = ui::Xaml;
namespace controls = xaml::Controls;
using AppWindow = ui::Windowing::AppWindow;
using Color = Windows::UI::Color;

// The RNW host owns the window class. Assign the executable's icon resource
// to this window directly, independently of our hidden title bar icon.
inline void SetWindowIcons(AppWindow const &window, UINT dpi) {
  auto load = [dpi](int metric) {
    int size = GetSystemMetricsForDpi(metric, dpi);
    return static_cast<HICON>(LoadImageW(GetModuleHandleW(nullptr), MAKEINTRESOURCEW(IDI_ICON1),
                                        IMAGE_ICON, size, size, LR_DEFAULTCOLOR));
  };
  auto taskbarIcon = load(SM_CXICON);
  auto titleIcon = load(SM_CXSMICON);
  window.Destroying([taskbarIcon, titleIcon](auto const &, auto const &) {
    if (taskbarIcon) DestroyIcon(taskbarIcon);
    if (titleIcon) DestroyIcon(titleIcon);
  });
  if (taskbarIcon) window.SetTaskbarIcon(ui::GetIconIdFromIcon(taskbarIcon));
  if (titleIcon) window.SetTitleBarIcon(ui::GetIconIdFromIcon(titleIcon));
  if (testServer) {
    auto hwnd = ui::GetWindowFromWindowId(window.Id());
    auto matches = [hwnd](WPARAM kind, HICON expected) {
      return expected && reinterpret_cast<HICON>(SendMessageW(hwnd, WM_GETICON, kind, 0)) == expected;
    };
    bool verified = matches(ICON_BIG, taskbarIcon) && matches(ICON_SMALL, titleIcon);
    TestLog(verified ? "Window icons verified" : "Window icon mismatch");
  }
}

inline void ConfigureWindow(AppWindow const &window, bool player) {
  auto id = window.Id();
  window.Title(L"NekoFin");
  auto hwnd = ui::GetWindowFromWindowId(id);
  auto dpi = GetDpiForWindow(hwnd);
  SetWindowIcons(window, dpi);
  auto area = ui::Windowing::DisplayArea::GetFromWindowId(id, ui::Windowing::DisplayAreaFallback::Primary)
                  .WorkArea();
  window.Resize({std::min(MulDiv(1280, dpi, 96), area.Width * 9 / 10),
                 std::min(MulDiv(player ? 720 : 850, dpi, 96), area.Height * 9 / 10)});
  if (!ui::Windowing::AppWindowTitleBar::IsCustomizationSupported()) return;
  auto bar = window.TitleBar();
  bar.ExtendsContentIntoTitleBar(true);
  bar.IconShowOptions(ui::Windowing::IconShowOptions::HideIconAndSystemMenu);
  bar.PreferredHeightOption(ui::Windowing::TitleBarHeightOption::Standard);
  Color clear{0, 0, 0, 0};
  bar.ButtonBackgroundColor(clear);
  bar.ButtonInactiveBackgroundColor(clear);
  if (player) {
    bar.ButtonForegroundColor(Color{255, 255, 255, 255});
    bar.ButtonInactiveForegroundColor(Color{255, 210, 210, 210});
  }
  TestLog("Content extended into system title bar");
}

REACT_STRUCT(SidebarAccount)
struct SidebarAccount {
  REACT_FIELD(name)
  std::wstring name;
  REACT_FIELD(type)
  std::wstring type;
  REACT_FIELD(username)
  std::wstring username;
  REACT_FIELD(avatarUri)
  std::wstring avatarUri;
  REACT_FIELD(selected)
  bool selected{};

  bool operator==(SidebarAccount const &) const = default;
};

// The XAML island occupies only the navigation column. Fabric continues to
// own the rest of the client area, including scrolling and media artwork.
class Sidebar {
  Microsoft::ReactNative::Xaml::XamlApplication m_app{nullptr};
  xaml::Hosting::DesktopWindowXamlSource m_island{nullptr};
  controls::Grid m_root{nullptr};
  controls::ListView m_menu{nullptr};
  controls::ListView m_settings{nullptr};
  int m_width{};
  bool m_updating{};
  std::function<void(std::string)> m_command;
  std::vector<std::wstring> m_labels;
  std::vector<SidebarAccount> m_accounts;
  bool m_dark{};

  static controls::TextBlock Text(std::wstring const &label, double size, bool bold = false) {
    controls::TextBlock text;
    text.Text(label);
    text.FontSize(size);
    text.VerticalAlignment(xaml::VerticalAlignment::Center);
    text.TextTrimming(xaml::TextTrimming::CharacterEllipsis);
    if (bold) text.FontWeight(Windows::UI::Text::FontWeight{600});
    return text;
  }
  static controls::FontIcon Icon(wchar_t glyph, double size = 18) {
    controls::FontIcon icon;
    icon.Glyph(hstring(std::wstring_view(&glyph, 1)));
    icon.FontFamily(xaml::Media::FontFamily(L"Segoe Fluent Icons, Segoe MDL2 Assets"));
    icon.FontSize(size);
    icon.Width(24);
    return icon;
  }
  static controls::StackPanel Row() {
    controls::StackPanel row;
    row.Orientation(controls::Orientation::Horizontal);
    row.VerticalAlignment(xaml::VerticalAlignment::Center);
    row.Spacing(12);
    return row;
  }
  static xaml::UIElement ServerIcon(SidebarAccount const &account) {
    if (!account.avatarUri.empty()) return UserPicture(account);
    controls::Image image;
    image.Width(24);
    image.Height(24);
    image.Stretch(xaml::Media::Stretch::Uniform);
    auto uri = account.type == L"emby" ? L"ms-appx:///Assets/emby.svg" : L"ms-appx:///Assets/jellyfin.svg";
    xaml::Media::Imaging::SvgImageSource source;
    source.Opened([](auto const &, auto const &) { TestLog("Sidebar server logo loaded"); });
    source.OpenFailed([](auto const &, auto const &) { TestLog("Sidebar server logo failed"); });
    source.UriSource(Windows::Foundation::Uri(uri));
    image.Source(source);
    return image;
  }
  static controls::PersonPicture UserPicture(SidebarAccount const &account) {
    controls::PersonPicture picture;
    picture.Width(28);
    picture.Height(28);
    picture.Margin({-2, 0, -2, 0});
    picture.DisplayName(account.username);
    try {
      xaml::Media::Imaging::BitmapImage source;
      source.ImageOpened([](auto const &, auto const &) { TestLog("Sidebar avatar loaded"); });
      source.ImageFailed([weak = make_weak(picture)](auto const &, auto const &) {
        if (auto current = weak.get()) current.ProfilePicture(nullptr);
        TestLog("Sidebar avatar unavailable");
      });
      source.UriSource(Windows::Foundation::Uri(account.avatarUri));
      picture.ProfilePicture(source);
    } catch (hresult_error const &) {
      TestLog("Sidebar avatar unavailable");
    }
    return picture;
  }
  controls::Button Toggle(std::wstring const &label) {
    controls::Button button;
    button.Background(xaml::Media::SolidColorBrush(Color{0, 0, 0, 0}));
    button.BorderThickness({0, 0, 0, 0});
    button.Padding({8, 6, 8, 6});
    button.MinHeight(36);
    button.Content(Icon(L'\uE700', 17));
    xaml::Automation::AutomationProperties::SetName(button, label);
    controls::ToolTipService::SetToolTip(button, box_value(hstring(label)));
    button.Click([this](auto const &, auto const &) {
      if (m_command) m_command("toggle");
    });
    return button;
  }

  // The media, server and file rows share WinUI's full-width list item
  // template, including pointer, keyboard, focus and high-contrast states.
  controls::ListView List(bool selectable = false) {
    controls::ListView list;
    list.SelectionMode(selectable ? controls::ListViewSelectionMode::Single
                                  : controls::ListViewSelectionMode::None);
    list.IsItemClickEnabled(true);
    list.ItemClick([this](auto const &, controls::ItemClickEventArgs const &args) {
      if (m_updating || !m_command) return;
      auto item = args.ClickedItem().as<xaml::FrameworkElement>();
      m_command(to_string(unbox_value<hstring>(item.Tag())));
    });
    return list;
  }
  void AddItem(controls::ListView const &list, xaml::UIElement const &icon,
               std::wstring const &label, std::string const &command,
               bool enabled = true, bool checked = false) {
    controls::ListViewItem entry;
    controls::Grid row;
    row.Children().Append(icon);
    icon.as<xaml::FrameworkElement>().HorizontalAlignment(xaml::HorizontalAlignment::Left);
    if (m_width >= 200) {
      auto text = Text(label, 15);
      text.Margin({36, 0, checked ? 26.0 : 0.0, 0});
      row.Children().Append(text);
      if (checked) {
        auto mark = Icon(L'\uE73E', 13);
        mark.HorizontalAlignment(xaml::HorizontalAlignment::Right);
        row.Children().Append(mark);
      }
    } else {
      controls::ToolTipService::SetToolTip(entry, box_value(hstring(label)));
    }
    auto tag = box_value(to_hstring(command));
    row.Tag(tag);
    entry.Tag(tag);
    entry.Content(row);
    entry.HorizontalContentAlignment(xaml::HorizontalAlignment::Stretch);
    entry.Height(44);
    entry.Padding({12, 0, 4, 0});
    entry.IsEnabled(enabled);
    xaml::Automation::AutomationProperties::SetName(entry, label);
    list.Items().Append(entry);
  }
  void Layout() {
    if (!m_island) return;
    auto window = AppWindow::GetFromWindowId(mainId);
    if (!window || window.ClientSize().Height <= 0) return;
    int width = MulDiv(m_width, GetDpiForWindow(ui::GetWindowFromWindowId(mainId)), 96);
    m_island.SiteBridge().MoveAndResize({0, 0, width, window.ClientSize().Height});
  }
  void Initialize() {
    m_app = Microsoft::ReactNative::Xaml::XamlApplication::Current();
    if (!m_app) m_app = Microsoft::ReactNative::Xaml::XamlApplication();
    TestLog("WinUI application ready");
    m_island = xaml::Hosting::DesktopWindowXamlSource();
    m_island.Initialize(mainId);
    m_root = controls::Grid();
    m_island.Content(m_root);
    auto window = AppWindow::GetFromWindowId(mainId);
    window.Changed([this](auto const &, auto const &args) {
      if (args.DidSizeChange() || args.DidPositionChange()) Layout();
    });
    window.Destroying([this](auto const &, auto const &) {
      m_command = nullptr;
      if (m_island) m_island.Close();
      m_menu = nullptr;
      m_settings = nullptr;
      m_root = nullptr;
      m_island = nullptr;
      m_app = nullptr;
    });
    Layout();
    m_island.SiteBridge().Show();
    m_island.SiteBridge().MoveInZOrderAtTop();
  }
  void Build() {
    bool compact = m_width < 200;
    m_root.Children().Clear();
    m_root.RowDefinitions().Clear();
    m_root.RequestedTheme(m_dark ? xaml::ElementTheme::Dark : xaml::ElementTheme::Light);
    m_root.Background(
        xaml::Media::SolidColorBrush(m_dark ? Color{255, 27, 28, 31} : Color{255, 244, 245, 248}));
    m_root.Padding({8, 36, 8, 12});
    for (auto unit : {xaml::GridUnitType::Auto, xaml::GridUnitType::Star, xaml::GridUnitType::Auto}) {
      controls::RowDefinition row;
      row.Height({1, unit});
      m_root.RowDefinitions().Append(row);
    }
    auto head = Row();
    head.Margin({4, 0, 0, 14});
    head.Children().Append(Toggle(m_labels[compact ? 5 : 6]));
    m_root.Children().Append(head);

    controls::StackPanel body;
    body.Spacing(5);

    if (!compact) {
      auto section = Text(m_labels[4], 13, true);
      section.Opacity(.63);
      section.Margin({14, 6, 0, 4});
      body.Children().Append(section);
    }
    m_menu = List(true);
    constexpr wchar_t icons[] = {L'\uE80F', L'\uEDA2', L'\uEB51', L'\uE721'};
    for (int i = 0; i < 4; ++i) {
      AddItem(m_menu, Icon(icons[i]), m_labels[i], std::to_string(i), !m_accounts.empty() || i == 1);
    }
    if (verifyScreens) {
      m_menu.Loaded([this](auto const &sender, auto const &) {
        auto list = sender.template as<controls::ListView>();
        if (list.ActualWidth() > 0 && list.ActualHeight() > 0 && m_island &&
            m_island.SiteBridge().IsVisible()) {
          TestLog("WinUI nav layout " + std::to_string(int(list.ActualWidth())) + " x " +
                  std::to_string(int(list.ActualHeight())));
          if (m_command) m_command("ready");
        }
      });
    }
    body.Children().Append(m_menu);
    if (!m_accounts.empty()) {
      if (!compact) {
        auto section = Text(m_labels[1], 13, true);
        section.Opacity(.63);
        section.Margin({14, 20, 0, 4});
        body.Children().Append(section);
      }
      auto servers = List();
      for (size_t i = 0; i < m_accounts.size(); ++i) {
        auto const &account = m_accounts[i];
        AddItem(servers, ServerIcon(account), account.name, "server:" + std::to_string(i),
                true, account.selected);
      }
      body.Children().Append(servers);
    }
    controls::ScrollViewer scroll;
    scroll.Content(body);
    controls::Grid::SetRow(scroll, 1);
    m_root.Children().Append(scroll);

    controls::StackPanel foot;
    auto file = List();
    AddItem(file, Icon(L'\uE8E5'), m_labels[7], "file");
    foot.Children().Append(file);
    m_settings = List(true);
    AddItem(m_settings, Icon(L'\uE713'), m_labels[8], "settings");
    foot.Children().Append(m_settings);
    controls::Grid::SetRow(foot, 2);
    m_root.Children().Append(foot);
    TestLog("WinUI sidebar mounted");
  }

 public:
  void Update(int width, bool dark, bool cover, int selected,
              std::vector<std::wstring> const &labels, std::vector<SidebarAccount> const &accounts,
              std::function<void(std::string)> const &send) {
    if (labels.size() != 9) return;
    auto window = AppWindow::GetFromWindowId(mainId);
    if (!window) return;
    if (ui::Windowing::AppWindowTitleBar::IsCustomizationSupported()) {
      auto bar = window.TitleBar();
      auto foreground = dark || cover ? Color{255, 255, 255, 255} : Color{255, 24, 24, 26};
      bar.ButtonForegroundColor(foreground);
      bar.ButtonInactiveForegroundColor(foreground);
    }
    if (width == 0) {
      if (m_island) m_island.SiteBridge().Hide();
      return;
    }
    m_command = send;
    bool rebuild = !m_menu || dark != m_dark || m_labels != labels ||
                   m_accounts != accounts || (width < 200) != (m_width < 200);
    m_width = width;
    m_dark = dark;
    m_labels = labels;
    m_accounts = accounts;
    if (!m_island) Initialize();
    Layout();
    if (!m_island.SiteBridge().IsVisible()) m_island.SiteBridge().Show();
    m_updating = true;
    if (rebuild) Build();
    m_menu.SelectedIndex(selected == 4 ? -1 : selected);
    m_settings.SelectedIndex(selected == 4 ? 0 : -1);
    m_updating = false;
  }
};

inline Sidebar sidebar;
REACT_MODULE(NekofinShell)
struct NekofinShell {
  Microsoft::ReactNative::ReactDispatcher dispatcher;
  REACT_EVENT(command, L"nekofinShellCommand")
  std::function<void(std::string)> command;
  REACT_INIT(Initialize)
  void Initialize(Microsoft::ReactNative::ReactContext const &context) noexcept {
    dispatcher = context.UIDispatcher();
  }
  REACT_METHOD(Update, L"update")
  void Update(int32_t width, bool dark, bool cover, int32_t selected,
              std::vector<std::wstring> labels, std::vector<SidebarAccount> accounts,
              Microsoft::ReactNative::ReactPromise<bool> response) noexcept {
    dispatcher.Post(
        [width, dark, cover, selected, labels = std::move(labels), accounts = std::move(accounts),
         send = command, response] {
          try {
            sidebar.Update(width, dark, cover, selected, labels, accounts, send);
            response.Resolve(true);
          } catch (hresult_error const &error) {
            TestLog("WinUI unavailable " + std::to_string(error.code().value));
            response.Resolve(false);
          }
        });
  }
};
}  // namespace winrt::Nekofin
