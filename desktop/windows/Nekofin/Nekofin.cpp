// Nekofin.cpp : Defines the entry point for the application.
//

#include "pch.h"
#include "Nekofin.h"

#include "AutolinkedNativeModules.g.h"

#include "NativeModules.h"
#include "AccountStore.h"
#include "TestServer.h"
#include "WindowShell.h"
#include "SettingsForm.h"
#include "PlayerFlyout.h"
#include "ArtworkBrush.h"

// A PackageProvider containing any turbo modules you define within this app project
struct CompReactPackageProvider
    : winrt::implements<CompReactPackageProvider, winrt::Microsoft::ReactNative::IReactPackageProvider> {
 public:  // IReactPackageProvider
  void CreatePackage(winrt::Microsoft::ReactNative::IReactPackageBuilder const &packageBuilder) noexcept {
    AddAttributedModules(packageBuilder, true);
    winrt::Nekofin::RegisterArtwork(packageBuilder);
    winrt::Nekofin::RegisterVideo(packageBuilder);
  }
};

namespace winrt::Nekofin {
// One additional Fabric root shares the main host, dispatcher and JS runtime.
// Hide the window on close, releasing the video tree and decoder from JS.
static weak_ref<rn::ReactNativeWin32App> application;
static rn::ReactNativeWindow playerSurface{nullptr};

static void TrackPresenter(rn::ReactNativeWindow const &surface) {
  auto appWindow = surface.AppWindow();
  // When the presenter changes, the size notification can precede removal
  // of the resize frame. Re-measure the Fabric island once the frame settles.
  auto host = winrt::make_weak(surface);
  appWindow.Changed([host](auto const &, auto const &args) {
    if (!args.DidPresenterChange()) return;
    winrt::Microsoft::UI::Dispatching::DispatcherQueue::GetForCurrentThread().TryEnqueue([host] {
      auto window = host.get();
      if (!window || !window.AppWindow()) return;
      auto hwnd = winrt::Microsoft::UI::GetWindowFromWindowId(window.AppWindow().Id());
      RECT client{};
      if (!GetClientRect(hwnd, &client) || !client.right || !client.bottom || IsIconic(hwnd)) return;
      // Resize the child HWND as well. Otherwise it clips the new island
      // bounds to the previous overlapped window's non-client margins.
      if (auto bridge =
              window.ContentSiteBridge().try_as<winrt::Microsoft::UI::Content::DesktopChildSiteBridge>()) {
        using Policy = winrt::Microsoft::UI::Content::ContentSizePolicy;
        bridge.ResizePolicy(Policy::None);
        bridge.MoveAndResize({0, 0, client.right, client.bottom});
        bridge.ResizePolicy(Policy::ResizeContentToParentWindow);
      }
      auto island = window.ReactNativeIsland();
      float scale = island.ScaleFactor();
      winrt::Microsoft::ReactNative::LayoutConstraints bounds{};
      bounds.LayoutDirection = winrt::Microsoft::ReactNative::LayoutDirection::Undefined;
      bounds.MaximumSize = bounds.MinimumSize = {client.right / scale, client.bottom / scale};
      island.Arrange(bounds, {0, 0});
      winrt::Nekofin::TestLog("Player viewport " + std::to_string(int(bounds.MaximumSize.Width)) + " x " +
                              std::to_string(int(bounds.MaximumSize.Height)));
    });
  });
}

REACT_MODULE(NekofinPlayerWindow)
struct NekofinPlayerWindow {
  rn::ReactDispatcher dispatcher;
  REACT_EVENT(closed, L"nekofinPlayerWindowClosed")
  std::function<void(bool)> closed;

  REACT_INIT(Initialize)
  void Initialize(rn::ReactContext const &context) noexcept {
    dispatcher = context.UIDispatcher();
  }

  REACT_METHOD(Show, L"show")
  void Show(rn::ReactPromise<void> result) noexcept {
    dispatcher.Post([send = closed, result] {
      try {
        if (!playerSurface) {
          auto app = application.get();
          if (!app) {
            result.Reject("Application closed");
            return;
          }
          auto surface = rn::ReactNativeWindow::CreateFromCompositor(
              app.ReactNativeWindow().ReactNativeIsland().Compositor());
          auto window = surface.AppWindow();
          playerId = window.Id();
          ConfigureWindow(window, true);
          TrackPresenter(surface);
          window.Closing([send](auto const &sender, auto const &args) {
            args.Cancel(true);
            playerMenu.Hide();
            sender.Hide();
            send(true);
          });
          rn::ReactViewOptions options;
          options.ComponentName(L"NekoFinPlayer");
          surface.ReactNativeIsland().ReactViewHost(
              rn::ReactCoreInjection::MakeViewHost(app.ReactNativeHost(), options));
          playerSurface = surface;
          TestLog("Player window created");
        }
        auto window = playerSurface.AppWindow();
        auto hwnd = ui::GetWindowFromWindowId(playerId);
        if (IsIconic(hwnd)) ShowWindow(hwnd, SW_RESTORE);
        window.Show(true);
        window.MoveInZOrderAtTop();
        result.Resolve();
      } catch (hresult_error const &error) {
        TestLog("Player window failed " + std::to_string(error.code().value));
        result.Reject("Player window unavailable");
      }
    });
  }

  REACT_METHOD(Hide, L"hide")
  void Hide() noexcept {
    dispatcher.Post([] {
      if (!playerSurface) return;
      playerMenu.Hide();
      playerSurface.AppWindow().Hide();
    });
  }
};
}  // namespace winrt::Nekofin

// The entry point of the Win32 application
_Use_decl_annotations_ int CALLBACK WinMain(HINSTANCE, HINSTANCE, PSTR commandLine, int) {
  winrt::Nekofin::verifyPlayback = strcmp(commandLine, "--verify-playback") == 0;
  winrt::Nekofin::previewPlayer = strcmp(commandLine, "--preview-player") == 0;
  winrt::Nekofin::verifyScreens = strcmp(commandLine, "--verify-screens") == 0;
  winrt::Nekofin::verifyPackage = strcmp(commandLine, "--verify-package") == 0;
  winrt::Nekofin::testServer = winrt::Nekofin::verifyPackage || winrt::Nekofin::verifyPlayback ||
                               winrt::Nekofin::verifyScreens ||
                               winrt::Nekofin::previewPlayer || strcmp(commandLine, "--test-server") == 0;
  // Initialize WinRT
  winrt::init_apartment(winrt::apartment_type::single_threaded);

  // Enable per monitor DPI scaling
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);

  // Find the path hosting the app exe file
  WCHAR appDirectory[MAX_PATH];
  GetModuleFileNameW(NULL, appDirectory, MAX_PATH);
  PathCchRemoveFileSpec(appDirectory, MAX_PATH);

  // Create a ReactNativeWin32App with the ReactNativeAppBuilder
  auto reactNativeWin32App{winrt::Microsoft::ReactNative::ReactNativeAppBuilder().Build()};

  // Configure the initial InstanceSettings for the app's ReactNativeHost
  auto settings{reactNativeWin32App.ReactNativeHost().InstanceSettings()};
  // Register any autolinked native modules
  RegisterAutolinkedNativeModulePackages(settings.PackageProviders());
  // Register any native modules defined within this app project
  settings.PackageProviders().Append(winrt::make<CompReactPackageProvider>());

#if BUNDLE
  // Load the JS bundle from a file (not Metro):
  // Set the path (on disk) where the .bundle file is located
  settings.BundleRootPath(std::wstring(L"file://").append(appDirectory).append(L"\\Bundle\\").c_str());
  // Set the name of the bundle file (without the .bundle extension)
  settings.JavaScriptBundleFile(L"index.windows");
  // Disable hot reload
  settings.UseFastRefresh(false);
#else
  // Load the JS bundle from Metro
  settings.JavaScriptBundleFile(L"index");
  // Enable hot reload
  settings.UseFastRefresh(true);
#endif
#if _DEBUG
  // For Debug builds
  // Enable Direct Debugging of JS
  settings.UseDirectDebugger(true);
  // Enable the Developer Menu
  settings.UseDeveloperSupport(true);
#else
  // For Release builds:
  // Disable Direct Debugging of JS
  settings.UseDirectDebugger(false);
  // Disable the Developer Menu
  settings.UseDeveloperSupport(false);
#endif

  // Get the AppWindow so we can configure its initial title and size
  auto appWindow{reactNativeWin32App.AppWindow()};
  winrt::Nekofin::mainId = appWindow.Id();
  winrt::Nekofin::ConfigureWindow(appWindow, false);
  winrt::Nekofin::application = winrt::make_weak(reactNativeWin32App);
  appWindow.Destroying([](auto const &, auto const &) {
    winrt::Nekofin::playerSurface = nullptr;
  });

  // Get the ReactViewOptions so we can set the initial RN component to load
  auto viewOptions{reactNativeWin32App.ReactViewOptions()};
  viewOptions.ComponentName(L"Nekofin");

  // Start the app
  reactNativeWin32App.Start();
  return 0;
}
