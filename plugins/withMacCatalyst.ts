import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  CodeGenerator,
  IOSConfig,
  withAppDelegate,
  withEntitlementsPlist,
  withFinalizedMod,
  withPodfile,
  withXcodeProject,
  type ConfigPlugin,
} from '@expo/config-plugins';

const withMacCatalyst: ConfigPlugin = (config) => {
  // expo-build-properties owns the single-scene manifest and checks it again on
  // every prebuild. Derive a Catalyst plist without modifying Expo's input.
  withFinalizedMod(config, [
    'ios',
    (mod) => {
      const { platformProjectRoot, projectName } = mod.modRequest;
      execFileSync(
        'plutil',
        [
          '-replace',
          'UIApplicationSceneManifest.UIApplicationSupportsMultipleScenes',
          '-bool',
          'true',
          '-o',
          `${projectName}/Info-macOS.plist`,
          `${projectName}/Info.plist`,
        ],
        { cwd: platformProjectRoot },
      );
      // Scale the foreground in Expo's generated Catalyst catalog only. AppKit
      // supplies the surrounding mask and shadow at every Dock resolution.
      const icon = mod.ios?.icon;
      if (projectName && typeof icon === 'string' && icon.endsWith('.icon')) {
        const path = join(platformProjectRoot, projectName, basename(icon), 'icon.json');
        const catalog = JSON.parse(readFileSync(path, 'utf8'));
        for (const group of catalog.groups) {
          group.position = { scale: 1.125, 'translation-in-points': [0, 0] };
        }
        writeFileSync(path, JSON.stringify(catalog, null, 2));
      }
      return mod;
    },
  ]);

  withAppDelegate(config, (mod) => {
    const delegate = mod.modResults;
    // Keep Expo's root controller and install a resizable parent for the Catalyst surface.
    const anchor = /^class ReactNativeDelegate: ExpoReactNativeFactoryDelegate \{/m;
    delegate.contents = CodeGenerator.mergeContents({
      src: delegate.contents,
      tag: 'nekofin-window-import',
      anchor,
      offset: 0,
      comment: '//',
      newSrc: `#if targetEnvironment(macCatalyst)
internal import NativeLayout

extension AppDelegate: PlayerWindowProviding {
  func application(_ application: UIApplication, configurationForConnecting session: UISceneSession,
                   options: UIScene.ConnectionOptions) -> UISceneConfiguration {
    PlayerWindowScene.configuration(for: session, options: options)
      ?? UISceneConfiguration(name: "Default Configuration", sessionRole: session.role)
  }

  func startPlayer(in window: UIWindow) {
    reactNativeFactory?.startReactNative(withModuleName: "NekoFinPlayer", in: window, launchOptions: nil)
  }
}
#endif`,
    }).contents;
    delegate.contents = CodeGenerator.mergeContents({
      src: delegate.contents,
      tag: 'nekofin-window-viewport',
      anchor,
      offset: 1,
      comment: '//',
      newSrc: `  #if targetEnvironment(macCatalyst)
  // Expo's splash screen retains the launch root. It belongs only to the browser.
  override func customize(_ rootView: UIView) {
    if !PlayerWindowScene.isOpening { super.customize(rootView) }
  }

  override func setRootView(_ rootView: UIView, toRootViewController controller: UIViewController) {
    super.setRootView(WindowViewport(surface: rootView), toRootViewController: controller)
  }
  #endif`,
    }).contents;
    return mod;
  });

  withEntitlementsPlist(config, (mod) => {
    Object.assign(mod.modResults, {
      'com.apple.security.app-sandbox': true,
      'com.apple.security.network.client': true,
      // PlaybackCache serves MPV from a temporary listener bound to 127.0.0.1.
      'com.apple.security.network.server': true,
      'com.apple.security.files.user-selected.read-only': true,
    });
    return mod;
  });

  withPodfile(config, (mod) => {
    mod.modResults.contents = mod.modResults.contents.replace(
      ':mac_catalyst_enabled => false',
      ':mac_catalyst_enabled => true',
    );
    return mod;
  });

  return withXcodeProject(config, (mod) => {
    const project = mod.modResults;
    const projectName = mod.modRequest.projectName!;
    project.updateBuildProperty('SUPPORTS_MACCATALYST', 'YES', undefined, projectName);
    project.updateBuildProperty(
      '"INFOPLIST_FILE[sdk=macosx*]"',
      `${projectName}/Info-macOS.plist`,
      undefined,
      projectName,
    );
    // MoltenVK queries the GPU via IOKit on Catalyst.
    IOSConfig.XcodeUtils.addFramework({ project, projectName, framework: 'IOKit.framework' });
    return mod;
  });
};

export default withMacCatalyst;
