import {
  CodeGenerator,
  IOSConfig,
  withAppDelegate,
  withEntitlementsPlist,
  withPodfile,
  withXcodeProject,
  type ConfigPlugin,
} from '@expo/config-plugins';

const withMacCatalyst: ConfigPlugin = (config) => {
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
#endif`,
    }).contents;
    delegate.contents = CodeGenerator.mergeContents({
      src: delegate.contents,
      tag: 'nekofin-window-viewport',
      anchor,
      offset: 1,
      comment: '//',
      newSrc: `  #if targetEnvironment(macCatalyst)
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
    // MoltenVK queries the GPU via IOKit on Catalyst.
    IOSConfig.XcodeUtils.addFramework({ project, projectName, framework: 'IOKit.framework' });
    return mod;
  });
};

export default withMacCatalyst;
