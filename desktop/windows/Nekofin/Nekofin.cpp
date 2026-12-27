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

// The entry point of the Win32 application
_Use_decl_annotations_ int CALLBACK WinMain(HINSTANCE, HINSTANCE, PSTR commandLine, int) {
  winrt::Nekofin::verifyPlayback = strcmp(commandLine, "--verify-playback") == 0;
  winrt::Nekofin::previewPlayer = strcmp(commandLine, "--preview-player") == 0;
  winrt::Nekofin::verifyScreens = strcmp(commandLine, "--verify-screens") == 0;
  winrt::Nekofin::testServer = winrt::Nekofin::verifyPlayback || winrt::Nekofin::verifyScreens ||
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
  winrt::Nekofin::ConfigureWindow(appWindow);
  // When the presenter changes, the size notification can precede removal
  // of the resize frame. Re-measure the Fabric island once the frame settles.
  auto host = winrt::make_weak(reactNativeWin32App.ReactNativeWindow());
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

  // Get the ReactViewOptions so we can set the initial RN component to load
  auto viewOptions{reactNativeWin32App.ReactViewOptions()};
  viewOptions.ComponentName(L"Nekofin");

  // Start the app
  reactNativeWin32App.Start();
  return 0;
}
