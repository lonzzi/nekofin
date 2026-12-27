#pragma once

#include "WindowShell.h"
#include <winrt/Microsoft.UI.Xaml.Controls.Primitives.h>
#include <winrt/Microsoft.UI.Xaml.Input.h>
#include <winrt/Windows.System.h>
#include <cmath>
#include <set>
#pragma comment(lib, "Gdi32.lib")

namespace winrt::Nekofin {
namespace rn = Microsoft::ReactNative;

// A single XAML island per visible form. React still owns the screen, routes,
// settings and validation. Reuse each control while editing so that focus,
// IME composition, pointer capture and scroll position survive React updates.
class SettingsFormHost {
  using Model = rn::JSValue;
  using Handler = std::function<void(rn::JSValueObject)>;
  using Binding = std::function<void(Model const &)>;
  xaml::Hosting::DesktopWindowXamlSource m_source{nullptr};
  controls::ScrollViewer m_scroll{nullptr};
  controls::StackPanel m_body{nullptr};
  std::vector<Binding> m_bind;
  Handler m_send;
  std::string m_page, m_shape;
  bool m_updating{}, m_compact{};

  static hstring String(Model const &v) {
    return v.TryGetString() ? to_hstring(v.AsString()) : hstring{};
  }
  static auto Brush(Color color) { return xaml::Media::SolidColorBrush(color); }
  static controls::TextBlock Label(hstring const &value, double size, bool strong = false) {
    controls::TextBlock text;
    text.Text(value);
    text.FontSize(size);
    if (strong) text.FontWeight(Windows::UI::Text::FontWeight{600});
    text.TextWrapping(xaml::TextWrapping::Wrap);
    text.VerticalAlignment(xaml::VerticalAlignment::Center);
    return text;
  }
  static void SetText(controls::TextBlock const &text, hstring const &value) {
    text.Text(value);
    text.Visibility(value.empty() ? xaml::Visibility::Collapsed : xaml::Visibility::Visible);
  }
  void Emit(std::string const &id, std::string value = {}) {
    if (!m_updating && m_send) m_send({{"page", m_page}, {"id", id}, {"value", std::move(value)}});
  }
  void Initialize() {
    m_source = xaml::Hosting::DesktopWindowXamlSource();
    m_source.Initialize(mainId);
    m_scroll = controls::ScrollViewer();
    m_scroll.HorizontalScrollMode(controls::ScrollMode::Disabled);
    m_scroll.VerticalScrollBarVisibility(controls::ScrollBarVisibility::Auto);
    m_scroll.HorizontalContentAlignment(xaml::HorizontalAlignment::Stretch);
    m_source.Content(m_scroll);
    AppWindow::GetFromWindowId(mainId).Destroying([this](auto const &, auto const &) {
      Clear();
      m_scroll = nullptr;
      if (m_source) m_source.Close();
      m_source = nullptr;
    });
  }
  void Clear() {
    m_send = nullptr;
    m_bind.clear();
    m_body = nullptr;
    m_page.clear();
    m_shape.clear();
    if (m_scroll) m_scroll.Content(nullptr);
  }
  void AddRow(controls::StackPanel const &group, Model const &model, bool dark) {
    auto kind = model["kind"].AsString();
    auto id = model["id"].AsString();
    auto name = String(model["title"]);
    controls::Grid grid;
    grid.MinHeight(54);
    grid.Padding({16, 9, 16, 9});
    grid.ColumnSpacing(16);
    for (auto unit : {xaml::GridUnitType::Star, xaml::GridUnitType::Auto}) {
      controls::ColumnDefinition column;
      column.Width({1, unit});
      grid.ColumnDefinitions().Append(column);
    }
    controls::StackPanel labels;
    labels.VerticalAlignment(xaml::VerticalAlignment::Center);
    labels.Spacing(3);
    auto title = Label(name, 15);
    auto subtitle = Label(L"", 13);
    subtitle.Opacity(0.68);
    auto tone = model["tone"].AsString();
    if (tone == "danger") title.Foreground(Brush(dark ? Color{255,255,132,132} : Color{255,190,40,43}));
    if (tone == "accent") title.Foreground(Brush(dark ? Color{255,115,201,255} : Color{255,0,98,177}));
    labels.Children().Append(title);
    labels.Children().Append(subtitle);
    grid.Children().Append(labels);
    auto logo = String(model["logo"]);
    if (!logo.empty()) {
      controls::Image image;
      image.Width(30);
      image.Height(30);
      image.HorizontalAlignment(xaml::HorizontalAlignment::Left);
      auto asset = logo == L"emby" ? L"ms-appx:///Assets/emby.svg" : L"ms-appx:///Assets/jellyfin.svg";
      image.Source(xaml::Media::Imaging::SvgImageSource(Windows::Foundation::Uri(asset)));
      grid.Children().Append(image);
      labels.Margin({44,0,0,0});
    }

    controls::Control input{nullptr};
    Binding bind;
    bool full = false;
    if (kind == "toggle") {
      controls::ToggleSwitch toggle;
      toggle.OnContent(box_value(L""));
      toggle.OffContent(box_value(L""));
      toggle.MinWidth(0);
      toggle.Width(44);
      toggle.Toggled([this,id](auto const &sender, auto const &) {
        Emit(id, sender.template as<controls::ToggleSwitch>().IsOn() ? "1" : "0");
      });
      bind = [toggle](Model const &row) { toggle.IsOn(row["checked"].AsBoolean()); };
      input = toggle;
    } else if (kind == "picker") {
      controls::ComboBox picker;
      picker.MinWidth(m_compact ? 106 : 150);
      picker.MaxWidth(m_compact ? 168 : 300);
      for (auto const &option : model["options"].AsArray())
        picker.Items().Append(box_value(String(option)));
      picker.SelectionChanged([this,id](auto const &sender, auto const &) {
        auto index = sender.template as<controls::ComboBox>().SelectedIndex();
        if (index >= 0) Emit(id, std::to_string(index));
      });
      bind = [picker](Model const &row) { picker.SelectedIndex(static_cast<int>(row["index"].AsDouble())); };
      input = picker;
    } else if (kind == "slider") {
      controls::Slider slider;
      slider.Minimum(model["min"].AsDouble());
      slider.Maximum(model["max"].AsDouble());
      slider.StepFrequency(model["step"].AsDouble());
      slider.Width(m_compact ? 125 : 225);
      slider.IsThumbToolTipEnabled(false);
      slider.ValueChanged([this,id](auto const &sender, auto const &) {
        Emit(id, std::to_string(sender.template as<controls::Slider>().Value()));
      });
      auto amount = Label(L"", 13);
      amount.Opacity(0.75);
      labels.Children().Append(amount);
      bind = [slider,amount](Model const &row) {
        double value = row["number"].AsDouble();
        if (std::abs(slider.Value() - value) > 0.00001) slider.Value(value);
        amount.Text(String(row["formatted"]));
      };
      input = slider;
    } else if (kind == "field") {
      controls::TextBox field;
      field.PlaceholderText(String(model["placeholder"]));
      field.Text(String(model["value"]));
      field.TextChanged([this,id](auto const &sender, auto const &) {
        Emit(id, to_string(sender.template as<controls::TextBox>().Text()));
      });
      field.KeyDown([this,id](auto const &, xaml::Input::KeyRoutedEventArgs const &args) {
        if (args.Key() == Windows::System::VirtualKey::Enter) Emit(id + ":submit");
      });
      input = field;
      full = true;
    } else if (kind == "choice") {
      controls::RadioButton choice;
      choice.GroupName(String(model["group"]));
      choice.Content(box_value(name));
      choice.Click([this,id](auto const &, auto const &) { Emit(id); });
      bind = [choice](Model const &row) { choice.IsChecked(row["checked"].AsBoolean()); };
      input = choice;
      full = true;
    } else if (kind == "action") {
      if (model["disclosure"].AsBoolean()) {
        controls::FontIcon arrow;
        arrow.Glyph(L"\uE76C");
        arrow.FontSize(13);
        arrow.Opacity(0.65);
        controls::Grid::SetColumn(arrow, 1);
        grid.Children().Append(arrow);
      }
      controls::Button button;
      button.Background(Brush({0,0,0,0}));
      button.BorderThickness({0,0,0,0});
      button.Padding({0,0,0,0});
      button.HorizontalAlignment(xaml::HorizontalAlignment::Stretch);
      button.HorizontalContentAlignment(xaml::HorizontalAlignment::Stretch);
      button.Content(grid);
      button.Click([this,id](auto const &, auto const &) { Emit(id); });
      xaml::Automation::AutomationProperties::SetName(button, name);
      group.Children().Append(button);
      input = button;
    }
    if (kind != "action") {
      if (input) {
        xaml::Automation::AutomationProperties::SetName(input, name);
        if (full) {
          labels.Visibility(xaml::Visibility::Collapsed);
          controls::Grid::SetColumnSpan(input, 2);
          input.HorizontalAlignment(xaml::HorizontalAlignment::Stretch);
        } else {
          controls::Grid::SetColumn(input, 1);
          input.HorizontalAlignment(xaml::HorizontalAlignment::Right);
        }
        input.VerticalAlignment(xaml::VerticalAlignment::Center);
        grid.Children().Append(input);
      }
      group.Children().Append(grid);
    }
    m_bind.push_back([input,labels,subtitle,bind](Model const &row) {
      const bool disabled = row["disabled"].AsBoolean();
      if (input) input.IsEnabled(!disabled);
      labels.Opacity(disabled ? 0.48 : 1.0);
      SetText(subtitle, String(row["subtitle"]));
      if (bind) bind(row);
    });
  }

  void Build(rn::JSValueArray const &rows, bool dark) {
    m_bind.clear();
    controls::StackPanel body;
    body.HorizontalAlignment(xaml::HorizontalAlignment::Left);
    controls::StackPanel group{nullptr};
    for (auto const &row : rows) {
      auto kind = row["kind"].AsString();
      if (kind == "section") {
        auto text = Label(L"", 14, true);
        text.Margin({5,0,5,8});
        text.Opacity(0.78);
        body.Children().Append(text);
        m_bind.push_back([text](Model const &v) { SetText(text, String(v["title"])); });
        controls::Border card;
        card.Background(Brush(dark ? Color{255,43,44,48} : Color{255,255,255,255}));
        card.BorderBrush(Brush(dark ? Color{22,255,255,255} : Color{16,0,0,0}));
        card.BorderThickness({1,1,1,1});
        card.CornerRadius({14,14,14,14});
        group = controls::StackPanel();
        card.Child(group);
        body.Children().Append(card);
      } else if (kind == "footer") {
        auto text = Label(L"", 13);
        text.Opacity(0.68);
        text.Margin({5,6,5,0});
        body.Children().Append(text);
        m_bind.push_back([text](Model const &v) { SetText(text, String(v["title"])); });
        controls::Border space;
        space.Height(22);
        body.Children().Append(space);
      } else if (group) {
        if (group.Children().Size()) {
          controls::Border line;
          line.Height(1);
          line.Margin({16,0,16,0});
          line.Background(Brush(dark ? Color{22,255,255,255} : Color{17,0,0,0}));
          group.Children().Append(line);
        }
        AddRow(group, row, dark);
      }
    }
    m_body = body;
    m_scroll.Content(body);
  }
 public:
  void Hide(std::string const &page) {
    if (m_source && m_page == page) {
      m_source.SiteBridge().Hide();
      Clear();
    }
  }
  void Update(std::string const &page, std::string const &shape, bool dark,
              double x, double y, double width, double height,
              rn::JSValueArray const &rows, Handler const &send) {
    if (!m_source) Initialize();
    m_updating = true;
    m_send = send;
    auto bridge = m_source.SiteBridge();
    const bool mounting = m_page != page;
    double scale = GetDpiForWindow(ui::GetWindowFromWindowId(mainId)) / 96.0;
    auto px = [scale](double n) { return static_cast<int>(std::round(n * scale)); };
    bridge.MoveAndResize({px(x),px(y),px(width),px(height)});
    bool compact = width < 530;
    if (m_page != page || m_shape != shape || compact != m_compact) {
      bool changedPage = m_page != page;
      m_page = page;
      m_shape = shape;
      m_compact = compact;
      m_scroll.RequestedTheme(dark ? xaml::ElementTheme::Dark : xaml::ElementTheme::Light);
      m_scroll.Background(Brush(dark ? Color{255,26,27,30} : Color{255,245,246,249}));
      Build(rows, dark);
      if (changedPage) m_scroll.ChangeView(nullptr, 0., nullptr, true);
    }
    const double content = std::clamp(width - 40, 1., 720.);
    m_body.Width(content);
    m_body.Margin({(width - content) / 2, 14, 0, 32});
    for (size_t i = 0; i < rows.size() && i < m_bind.size(); ++i) m_bind[i](rows[i]);
    m_updating = false;
    if (mounting || !bridge.IsVisible()) {
      bridge.Show();
      bridge.MoveInZOrderAtTop();
      TestLog("WinUI settings form mounted " + std::to_string(rows.size()));
    }
  }
};

inline SettingsFormHost formHost;
REACT_MODULE(NekofinSettingsForm)
struct NekofinSettingsForm {
  rn::ReactDispatcher dispatcher;
  REACT_SYNC_METHOD(NewId, L"newId")
  std::string NewId() noexcept {
    GUID id{};
    CoCreateGuid(&id);
    return to_string(to_hstring(id));
  }
  REACT_SYNC_METHOD(Locale, L"locale")
  std::string Locale() noexcept {
    wchar_t name[LOCALE_NAME_MAX_LENGTH]{};
    GetUserDefaultLocaleName(name, LOCALE_NAME_MAX_LENGTH);
    return to_string(name);
  }
  REACT_METHOD(Fonts, L"fonts")
  void Fonts(rn::ReactPromise<std::vector<std::wstring>> reply) noexcept {
    std::set<std::wstring> names;
    auto dc = GetDC(nullptr);
    LOGFONTW query{};
    query.lfCharSet = DEFAULT_CHARSET;
    EnumFontFamiliesExW(dc, &query, [](LOGFONTW const *font, TEXTMETRICW const *, DWORD, LPARAM param) -> int {
      if (font->lfFaceName[0] != L'@')
        reinterpret_cast<std::set<std::wstring> *>(param)->insert(font->lfFaceName);
      return 1;
    }, reinterpret_cast<LPARAM>(&names), 0);
    ReleaseDC(nullptr, dc);
    reply.Resolve(std::vector<std::wstring>(names.begin(), names.end()));
  }
  REACT_EVENT(change, L"nekofinSettingsChange")
  std::function<void(rn::JSValueObject)> change;
  REACT_INIT(Initialize)
  void Initialize(rn::ReactContext const &context) noexcept { dispatcher = context.UIDispatcher(); }
  REACT_METHOD(Update, L"update")
  void Update(std::string page, std::string shape, bool dark, double x, double y, double w, double h,
              rn::JSValueArray rows, rn::ReactPromise<bool> reply) noexcept {
    dispatcher.Post([page,shape,dark,x,y,w,h,rows=std::move(rows),send=change,reply] {
      try {
        formHost.Update(page,shape,dark,x,y,w,h,rows,send);
        reply.Resolve(true);
      } catch (hresult_error const &error) {
        TestLog("Settings form failed " + std::to_string(error.code().value));
        formHost.Hide(page);
        reply.Resolve(false);
      }
    });
  }
  REACT_METHOD(Hide, L"hide")
  void Hide(std::string page) noexcept {
    dispatcher.Post([page] { formHost.Hide(page); });
  }
};
} // namespace winrt::Nekofin
