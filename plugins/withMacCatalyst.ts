import {
  IOSConfig,
  withEntitlementsPlist,
  withPodfile,
  withXcodeProject,
  type ConfigPlugin,
} from '@expo/config-plugins';

const withMacCatalyst: ConfigPlugin = (config) => {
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
