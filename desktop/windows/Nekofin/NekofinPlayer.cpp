#include "pch.h"
#include "Nekofin.h"
#include "NativeModules.h"
#include "TestServer.h"
#include <chrono>
#include <commdlg.h>
#include <d3d11.h>
#include <d3d10.h>
#include <shlwapi.h>
#include <mpv/client.h>
#include <mpv/render_d3d11.h>
#include <winrt/Microsoft.UI.Composition.Interop.h>
#include <winrt/Microsoft.Graphics.DirectX.h>

#pragma comment(lib, "Comdlg32.lib")
#pragma comment(lib, "D3D11.lib")
#pragma comment(lib, "Shlwapi.lib")

namespace winrt::Nekofin {
namespace rn = Microsoft::ReactNative;
namespace comp = Microsoft::UI::Composition;
namespace dispatch = Microsoft::UI::Dispatching;
namespace windows = Microsoft::UI::Windowing;
using Send = std::function<void(rn::JSValueObject)>;

static std::wstring localFile;
static constexpr auto settingsKey = L"Software\\NekoFin\\Player";
static std::string ReadPreference(wchar_t const *key) {
  DWORD bytes{};
  if (RegGetValueW(HKEY_CURRENT_USER, settingsKey, key, RRF_RT_REG_SZ, nullptr, nullptr, &bytes)
          != ERROR_SUCCESS || !bytes || bytes > 1024 * 1024) return {};
  std::vector<wchar_t> data(bytes / sizeof(wchar_t) + 1);
  if (RegGetValueW(HKEY_CURRENT_USER, settingsKey, key, RRF_RT_REG_SZ, nullptr, data.data(), &bytes)
          != ERROR_SUCCESS) return {};
  return to_string(data.data());
}

static const char *PreferredLanguages(std::string const &language) {
  if (language == "zh") return "zh-Hans,chi,zho,zh,cmn";
  if (language == "en") return "eng,en";
  if (language == "ja") return "jpn,ja";
  if (language == "ko") return "kor,ko";
  return nullptr;
}

static void CheckMpv(int code) {
  if (code >= 0) return;
  TestLog("libmpv error " + std::to_string(code));
  throw hresult_error(E_FAIL);
}

// libmpv can wait for pending network I/O during shutdown.
static fire_and_forget DestroyMpv(mpv_handle *handle) {
  co_await resume_background();
  mpv_terminate_destroy(handle);
}

// The Composition surface can be a subrectangle of a pooled texture. Render
// into a private BGRA target, then copy into the exact BeginDraw offset.
struct Video : std::enable_shared_from_this<Video> {
  comp::SpriteVisual visual;
  comp::CompositionGraphicsDevice graphics{nullptr};
  comp::CompositionDrawingSurface surface{nullptr};
  comp::CompositionSurfaceBrush brush{nullptr};
  com_ptr<ID3D11Device> device;
  com_ptr<ID3D11DeviceContext> context;
  com_ptr<ID3D11Texture2D> texture;
  mpv_handle *player{};
  mpv_render_context *renderer{};
  dispatch::DispatcherQueueTimer timer{nullptr};
  windows::AppWindowPresenter previous{nullptr};
  Send send;
  int32_t id{};
  uint32_t width{}, height{}, targetWidth{}, targetHeight{}, frames{};
  static constexpr uint64_t reportIntervalMs = 160;
  uint64_t nextReport{};
  bool stopped{}, loaded{}, fill{}, trackError{}, softwareRenderer{}, hasSubtitles{};
  struct Callback {
    dispatch::DispatcherQueue queue{nullptr};
    std::weak_ptr<Video> owner;
    std::atomic_bool queued{};
  } callback;

  explicit Video(comp::Compositor const &compositor) : visual(compositor.CreateSpriteVisual()) {}

  double Number(char const *name, double fallback = 0) const {
    double value{};
    return mpv_get_property(player, name, MPV_FORMAT_DOUBLE, &value) < 0 ? fallback : value;
  }

  bool Flag(char const *name) const {
    int value{};
    return mpv_get_property(player, name, MPV_FORMAT_FLAG, &value) >= 0 && value;
  }

  std::string Text(std::string const &name) const {
    auto raw = mpv_get_property_string(player, name.c_str());
    if (!raw) return {};
    std::string value(raw);
    mpv_free(raw);
    return value;
  }

  void Set(char const *key, std::string const &value) {
    CheckMpv(mpv_set_property_string(player, key, value.c_str()));
  }

  void InitializeRenderer() {
    auto hr = D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr,
        D3D11_CREATE_DEVICE_BGRA_SUPPORT | D3D11_CREATE_DEVICE_VIDEO_SUPPORT,
        nullptr, 0, D3D11_SDK_VERSION, device.put(), nullptr, context.put());
    if (FAILED(hr)) {
      softwareRenderer = true;
      check_hresult(D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_WARP, nullptr,
          D3D11_CREATE_DEVICE_BGRA_SUPPORT, nullptr, 0, D3D11_SDK_VERSION, device.put(), nullptr, context.put()));
    }
    device.as<ID3D10Multithread>()->SetMultithreadProtected(TRUE);
    check_hresult(visual.Compositor().as<comp::ICompositorInterop>()->CreateGraphicsDevice(device.get(), &graphics));
    mpv_d3d11_init_params init{device.get()};
    mpv_render_param params[] = {
        {MPV_RENDER_PARAM_API_TYPE, const_cast<char *>(MPV_RENDER_API_TYPE_D3D11)},
        {MPV_RENDER_PARAM_D3D11_INIT_PARAMS, &init}, {}};
    CheckMpv(mpv_render_context_create(&renderer, player, params));
    callback.owner = weak_from_this();
    callback.queue = dispatch::DispatcherQueue::GetForCurrentThread();
    mpv_render_context_set_update_callback(renderer, [](void *user) {
      auto &data = *static_cast<Callback *>(user);
      if (data.queued.exchange(true)) return;
      data.queue.TryEnqueue([weak = data.owner] {
        if (auto self = weak.lock(); self && !self->stopped) {
          self->callback.queued = false;
          try {
            self->Draw();
          } catch (hresult_error const &e) {
            self->Fail(e.code().value);
          }
        }
      });
    }, &callback);
  }

  void Resize(uint32_t w, uint32_t h) {
    D3D11_TEXTURE2D_DESC desc{};
    desc.Width = w;
    desc.Height = h;
    desc.MipLevels = desc.ArraySize = desc.SampleDesc.Count = 1;
    desc.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
    desc.BindFlags = D3D11_BIND_RENDER_TARGET | D3D11_BIND_SHADER_RESOURCE;
    texture = nullptr;
    check_hresult(device->CreateTexture2D(&desc, nullptr, texture.put()));
    surface = graphics.CreateDrawingSurface(
        {float(w), float(h)}, Microsoft::Graphics::DirectX::DirectXPixelFormat::B8G8R8A8UIntNormalized,
        Microsoft::Graphics::DirectX::DirectXAlphaMode::Ignore);
    brush = visual.Compositor().CreateSurfaceBrush(surface);
    brush.Stretch(fill ? comp::CompositionStretch::UniformToFill : comp::CompositionStretch::Uniform);
    brush.HorizontalAlignmentRatio(0.5f);
    brush.VerticalAlignmentRatio(0.5f);
    visual.Brush(brush);
    targetWidth = w;
    targetHeight = h;
  }

  void Draw() {
    if (!(mpv_render_context_update(renderer) & MPV_RENDER_UPDATE_FRAME)) return;
    auto w = static_cast<uint32_t>(Number("dwidth"));
    auto h = static_cast<uint32_t>(Number("dheight"));
    if (!w || !h) return;
    width = w;
    height = h;
    // Supersample for sharp libass text only when subtitles are actually
    // selected. Otherwise let Composition scale the decoded texture directly.
    double scale = hasSubtitles && !softwareRenderer
        ? std::max(1.0, std::min(1920.0 / w, 1080.0 / h)) : 1.0;
    auto tw = static_cast<uint32_t>(w * scale + 0.5);
    auto th = static_cast<uint32_t>(h * scale + 0.5);
    if (tw != targetWidth || th != targetHeight) Resize(tw, th);
    mpv_d3d11_fbo frame{texture.get()};
    int block = 0;
    mpv_render_param params[] = {{MPV_RENDER_PARAM_D3D11_FBO, &frame},
                                 {MPV_RENDER_PARAM_BLOCK_FOR_TARGET_TIME, &block}, {}};
    context->ClearState();
    CheckMpv(mpv_render_context_render(renderer, params));
    auto target = surface.as<comp::ICompositionDrawingSurfaceInterop>();
    com_ptr<ID3D11Texture2D> buffer;
    POINT offset{};
    check_hresult(target->BeginDraw(nullptr, __uuidof(ID3D11Texture2D), buffer.put_void(), &offset));
    context->CopySubresourceRegion(buffer.get(), 0, offset.x, offset.y, 0, texture.get(), 0, nullptr);
    check_hresult(target->EndDraw());
    if (++frames == 1) {
      TestLog("First libmpv frame in RNW " + std::to_string(w) + " x " + std::to_string(h));
    }
    // A busy dispatcher can keep drawing until EOF without running its timer.
    // Sample after presenting, keeping the timer for pauses and buffering.
    Report();
  }

  void Tracks() {
    rn::JSValueArray items;
    auto count = static_cast<int>(Number("track-list/count"));
    for (int i = 0; i < count; ++i) {
      auto key = "track-list/" + std::to_string(i) + "/";
      auto type = Text(key + "type");
      if (type != "audio" && type != "sub") continue;
      items.emplace_back(rn::JSValueObject{
          {"type", type}, {"id", Number((key + "id").c_str())},
          {"lang", Text(key + "lang")}, {"title", Text(key + "title")},
          {"isExternal", Flag((key + "external").c_str())}});
    }
    TestLog("MPV tracks " + std::to_string(items.size()) + ", hwdec " + Text("hwdec-current"));
    send({{"id", id}, {"tracks", std::move(items)}});
  }

  void Report(bool force = false) {
    const auto now = GetTickCount64();
    if (!force && now < nextReport) return;
    nextReport = now + reportIntervalMs;
    bool changed = false;
    while (auto event = mpv_wait_event(player, 0)) {
      if (event->event_id == MPV_EVENT_NONE) break;
      if (event->event_id == MPV_EVENT_END_FILE) {
        auto end = static_cast<mpv_event_end_file *>(event->data);
        if (end->reason == MPV_END_FILE_REASON_ERROR) return Fail(end->error);
        if (end->reason == MPV_END_FILE_REASON_EOF) {
          send({{"id", id}, {"ended", true}});
          return;
        }
      }
      if (event->event_id == MPV_EVENT_COMMAND_REPLY && event->error < 0) {
        if (event->reply_userdata == 1) return Fail(event->error);
        if (event->reply_userdata == 2) trackError = true;
      }
      if (event->event_id == MPV_EVENT_FILE_LOADED) loaded = changed = true;
      if (event->event_id == MPV_EVENT_PROPERTY_CHANGE) changed = true;
    }
    if (changed && loaded) Tracks();
    bool paused = Flag("pause");
    bool buffering = !loaded || !frames || Flag("paused-for-cache") || Flag("seeking");
    const auto subtitle = Number("sid", -1);
    hasSubtitles = subtitle > 0;
    auto position = Number("time-pos");
    const auto sampledAt = std::chrono::duration<double, std::milli>(
        std::chrono::system_clock::now().time_since_epoch()).count();
    if (verifyPackage) {
      TestLog("Player sample " + std::to_string(int(position * 1000)) + " ms, " +
              std::to_string(frames) + " frames" + (softwareRenderer ? " (WARP)" : " (hardware)"));
    }
    send({{"id", id}, {"sampledAt", sampledAt}, {"position", position * 1000}, {"duration", Number("duration") * 1000},
          {"canSeek", loaded && Flag("seekable")}, {"playing", !paused && loaded},
          {"buffering", buffering}, {"frames", frames}, {"width", width}, {"height", height},
          {"videoCodec", Text("video-format")}, {"audioCodec", Text("audio-codec-name")},
          {"videoBitrate", Number("video-bitrate")}, {"audioBitrate", Number("audio-bitrate")},
          {"rate", Number("speed", 1)}, {"muted", Flag("mute")}, {"volume", Number("volume") / 100},
          {"aid", Number("aid", -1)}, {"sid", subtitle}, {"trackError", trackError},
          {"bufferedProgress", Number("demuxer-cache-time") * 1000},
          {"fullScreen", bool(previous)}});
    trackError = false;
  }

  void FullScreen(bool enabled) {
    if (enabled == bool(previous)) return;
    auto app = windows::AppWindow::GetFromWindowId(playerId);
    if (!app) return;
    if (enabled) {
      previous = app.Presenter();
      app.SetPresenter(windows::AppWindowPresenterKind::FullScreen);
    } else {
      app.SetPresenter(previous);
      previous = nullptr;
    }
  }

  void Stop() noexcept {
    if (stopped) return;
    stopped = true;
    try {
      if (timer) timer.Stop();
      FullScreen(false);
    } catch (...) {
    }

    if (renderer) {
      mpv_render_context_set_update_callback(renderer, nullptr, nullptr);
      mpv_render_context_free(renderer);
      renderer = nullptr;
    }
    if (player) DestroyMpv(std::exchange(player, nullptr));
    timer = nullptr;
    send = nullptr;
    TestLog("Embedded player closed");
  }
  ~Video() { Stop(); }

  void Fail(int32_t error) noexcept {
    if (stopped) return;
    TestLog("Video error " + std::to_string(error));
    if (send) send({{"id", id}, {"error", true}});
    Stop();
  }

  void Load(int32_t token, std::string const &url, double start, Send const &listener) {
    if (verifyPackage) localFile = L"NekoFin-test.y4m";
    if (!url.empty()) {
      Windows::Foundation::Uri uri{to_hstring(url)};
      if (uri.SchemeName() != L"http" && uri.SchemeName() != L"https") throw hresult_invalid_argument();
    } else if (localFile.empty()) throw hresult_invalid_argument();
    id = token;
    send = listener;
    if (!player) {
      player = mpv_create();
      if (!player) throw hresult_error(E_FAIL);
      auto option = [this](char const *key, char const *value) {
        CheckMpv(mpv_set_option_string(player, key, value));
      };
      option("vo", "libmpv");
      option("config", "no");
      option("load-scripts", "no");
      option("osc", "no");
      option("osd-level", "0");
      option("terminal", "no");
      option("input-default-bindings", "no");
      option("hwdec", "auto-safe");
      option("network-timeout", "20");
      option("sub-auto", url.empty() ? "exact" : "no");
      if (auto audio = PreferredLanguages(ReadPreference(L"playback.audioLanguage"))) option("alang", audio);
      if (auto subs = PreferredLanguages(ReadPreference(L"playback.subtitleLanguage"))) option("slang", subs);
      auto font = ReadPreference(L"playback.subtitleFont");
      option("sub-font", font.empty() || font == "auto" ? "Microsoft YaHei UI" : font.c_str());
      if (ReadPreference(L"playback.subtitlesEnabled") == "false") option("sid", "no");
      const auto rate = ReadPreference(L"playback.defaultRate");
      if (rate == "0.5" || rate == "0.75" || rate == "1.25" || rate == "1.5" || rate == "2")
        option("speed", rate.c_str());
      option("sub-font-size", "42");
      option("mute", verifyPackage || verifyPlayback || previewPlayer ? "yes" : "no");
      CheckMpv(mpv_initialize(player));
      InitializeRenderer();
      CheckMpv(mpv_observe_property(player, 0, "track-list", MPV_FORMAT_NONE));
      timer = callback.queue.CreateTimer();
      timer.Interval(std::chrono::milliseconds(reportIntervalMs));
      timer.Tick([weak = weak_from_this()](auto const &, auto const &) {
        if (auto v = weak.lock(); v && !v->stopped) {
          try {
            v->Report();
          } catch (hresult_error const &e) {
            v->Fail(e.code().value);
          }
        }
      });
      timer.Start();
      TestLog("Embedded " + Text("mpv-version") + " D3D11 started");
    }
    frames = 0;
    nextReport = 0;
    hasSubtitles = false;
    loaded = false;
    auto path = url.empty() ? to_string(localFile) : url;
    localFile.clear();
    auto options = "start=" + std::to_string(std::max(0.0, start) / 1000);
    if (!url.empty()) options += ",aid=auto,sid=no";
    char const *args[] = {"loadfile", path.c_str(), "replace", "-1", options.c_str(), nullptr};
    CheckMpv(mpv_command_async(player, 1, args));
  }

  void AddTrack(bool audio, int32_t index, std::string const &url) {
    if (!loaded || stopped) return;
    Windows::Foundation::Uri uri{to_hstring(url)};
    if (uri.SchemeName() != L"http" && uri.SchemeName() != L"https") throw hresult_invalid_argument();
    auto label = "NekoFin-" + std::to_string(index);
    char const *args[] = {audio ? "audio-add" : "sub-add", url.c_str(), "select", label.c_str(), nullptr};
    CheckMpv(mpv_command_async(player, 2, args));
  }

  void Control(std::string const &action, double value) {
    if (action == "close") return Stop();
    if (!player || stopped) return;
    if (action == "play" || action == "pause") Set("pause", action == "pause" ? "yes" : "no");
    if (action == "seek" && Flag("seekable")) {
      auto seconds = std::to_string(std::clamp(value / 1000.0, 0.0, Number("duration")));
      char const *args[] = {"seek", seconds.c_str(), "absolute+exact", nullptr};
      CheckMpv(mpv_command_async(player, 3, args));
    }
    if (action == "rate") Set("speed", std::to_string(std::clamp(value, 0.5, 2.0)));
    if (action == "mute") Set("mute", value == 0 ? "no" : "yes");
    if (action == "volume") {
      Set("volume", std::to_string(std::clamp(value, 0.0, 1.0) * 100));
      Set("mute", value <= 0 ? "yes" : "no");
    }
    if (action == "audio" || action == "subtitle") {
      Set(action == "audio" ? "aid" : "sid", value <= 0 ? "no" : std::to_string(int(value)));
      TestLog("MPV selected aid=" + Text("aid") + " sid=" + Text("sid"));
    }
    if (action == "aspect") {
      fill = value == 1;
      if (brush) brush.Stretch(fill ? comp::CompositionStretch::UniformToFill : comp::CompositionStretch::Uniform);
      Set("video-aspect-override", value == 2 ? "16:9" : value == 3 ? "4:3" : "-1");
    }
    if (action == "decode") Set("hwdec", value == 2 ? "no" : value == 1 ? "d3d11va" : "auto-safe");
    if (action == "fullscreen") FullScreen(value != 0);
    TestLog("Player control " + action);
    Report(true);
  }
};

static std::weak_ptr<Video> active;
struct VideoView : implements<VideoView, Windows::Foundation::IInspectable> {
  std::shared_ptr<Video> video;
  explicit VideoView(comp::Compositor const &compositor) : video(std::make_shared<Video>(compositor)) {
    active = video;
  }
};
struct VideoProps : implements<VideoProps, rn::IComponentProps> {
  void SetProp(uint32_t, hstring const &, rn::IJSValueReader const &) noexcept {}
};

void RegisterVideo(rn::IReactPackageBuilder const &package) {
  package.as<rn::IReactPackageBuilderFabric>().AddViewComponent(
      L"NekofinVideo", [](rn::IReactViewComponentBuilder const &builder) {
        auto viewBuilder = builder.as<rn::Composition::IReactCompositionViewComponentBuilder>();
        viewBuilder.SetViewFeatures(rn::Composition::ComponentViewFeatures::NativeBorder);
        builder.SetCreateProps(
            [](rn::ViewProps const &, rn::IComponentProps const &) { return make<VideoProps>(); });
        viewBuilder.SetViewComponentViewInitializer([](rn::Composition::ViewComponentView const &view) {
          view.UserData(make<VideoView>(view.Compositor()));
        });
        viewBuilder.SetCreateVisualHandler(
            [](rn::ComponentView const &view) { return view.UserData().as<VideoView>()->video->visual; });
      });
}

REACT_MODULE(NekofinPlayer)
struct NekofinPlayer {
  rn::ReactDispatcher dispatcher;
  REACT_EVENT(report, L"nekofinPlayback")
  Send report;
  REACT_INIT(Initialize)
  void Initialize(rn::ReactContext const &context) noexcept { dispatcher = context.UIDispatcher(); }

  // App and player preferences only. Account credentials never use this store.
  REACT_SYNC_METHOD(ReadSetting, L"readSetting")
  std::string ReadSetting(std::string key) noexcept {
    return ReadPreference(to_hstring(key).c_str());
  }

  REACT_METHOD(SaveSetting, L"saveSetting")
  void SaveSetting(std::string key, std::string value) noexcept {
    auto text = to_hstring(value);
    if (text.empty()) {
      RegDeleteKeyValueW(HKEY_CURRENT_USER, settingsKey, to_hstring(key).c_str());
      return;
    }
    if (text.size() >= 512 * 1024) return;
    RegSetKeyValueW(HKEY_CURRENT_USER, settingsKey, to_hstring(key).c_str(), REG_SZ, text.c_str(),
                    DWORD((text.size() + 1) * sizeof(wchar_t)));
  }

  REACT_METHOD(Pick, L"pick")
  void Pick(rn::ReactPromise<std::string> result) noexcept {
    dispatcher.Post([result] {
      wchar_t path[32768]{};
      OPENFILENAMEW dialog{};
      dialog.lStructSize = sizeof(dialog);
      dialog.hwndOwner = Microsoft::UI::GetWindowFromWindowId(mainId);
      dialog.lpstrFilter = L"视频文件\0*.mp4;*.m4v;*.mov;*.mkv;*.wmv;*.avi;*.webm\0所有文件\0*.*\0";
      dialog.lpstrFile = path;
      dialog.nMaxFile = ARRAYSIZE(path);
      dialog.Flags = OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR;
      if (!GetOpenFileNameW(&dialog)) {
        if (CommDlgExtendedError())
          result.Reject("Could not open file picker");
        else
          result.Resolve("");
        return;
      }
      localFile = path;
      result.Resolve(to_string(PathFindFileNameW(path)));
    });
  }

  REACT_METHOD(Open, L"open")
  void Open(int32_t token, std::string url, double start, rn::ReactPromise<void> result) noexcept {
    dispatcher.Post([token, url = std::move(url), start, send = report, result] {
      if (auto video = active.lock(); video && !video->stopped) {
        try {
          video->Load(token, url, start, send);
        } catch (hresult_error const &e) {
          video->Fail(e.code().value);
          result.Reject("Video unavailable");
          return;
        }
        result.Resolve();
      } else
        result.Reject("Video view unavailable");
    });
  }

  REACT_METHOD(AddTrack, L"addTrack")
  void AddTrack(int32_t token, bool audio, int32_t index, std::string url) noexcept {
    dispatcher.Post([token, audio, index, url = std::move(url)] {
      if (auto video = active.lock(); video && video->id == token) {
        try {
          video->AddTrack(audio, index, url);
        } catch (...) {
          video->trackError = true;
        }
      }
    });
  }

  REACT_METHOD(Control, L"control")
  void Control(int32_t token, std::string action, double value) noexcept {
    dispatcher.Post([token, action = std::move(action), value] {
      if (auto video = active.lock(); video && video->id == token) {
        try {
          video->Control(action, value);
        } catch (hresult_error const &error) {
          TestLog("Player control failed " + std::to_string(error.code().value));
        }
      }
    });
  }
};
}  // namespace winrt::Nekofin
