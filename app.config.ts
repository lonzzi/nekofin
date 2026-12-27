import 'tsx/cjs';

import { ExpoConfig } from '@expo/config';

import { getBuildRuntimeVersion, getOtaChannel, validateOtaURL } from './config/ota';
import { resolveBuildReleaseTag, resolveIosBuildNumber } from './config/release';
import updatesConfig from './config/updates.json';
import packageJson from './package.json';

const IS_DEV = process.env.APP_VARIANT === 'development';
const IS_PREVIEW = process.env.APP_VARIANT === 'preview';

const getUniqueIdentifier = () => {
  if (IS_DEV) {
    return 'com.lonzzi.nekofin.dev';
  }

  if (IS_PREVIEW) {
    return 'com.lonzzi.nekofin.preview';
  }

  return 'com.lonzzi.nekofin';
};

const getAppName = () => {
  if (IS_DEV) {
    return 'nekofin (dev)';
  }

  if (IS_PREVIEW) {
    return 'nekofin (preview)';
  }

  return 'nekofin';
};

export default ({ config: _config }: { config: ExpoConfig }): ExpoConfig => {
  const isMac = process.env.APP_VARIANT === 'macos';
  const releaseTag = resolveBuildReleaseTag(packageJson.version, process.env.NEKOFIN_RELEASE_TAG);
  const variant = IS_DEV ? 'development' : IS_PREVIEW ? 'preview' : 'production';
  const otaURL = validateOtaURL(process.env.NEKOFIN_OTA_URL ?? updatesConfig.url);
  return {
    name: getAppName(),
    slug: 'nekofin',
    version: packageJson.version,
    runtimeVersion: getBuildRuntimeVersion(process.env.NEKOFIN_NATIVE_RUNTIME),
    updates: isMac
      ? { enabled: false }
      : {
          enabled: !IS_DEV && Boolean(otaURL),
          ...(otaURL ? { url: otaURL } : {}),
          checkAutomatically: 'NEVER',
          fallbackToCacheTimeout: 0,
          enableBsdiffPatchSupport: false,
          codeSigningCertificate: './updates/server/ota-certificate.crt',
          codeSigningMetadata: { keyid: 'main', alg: 'rsa-v1_5-sha256' },
          requestHeaders: {
            'expo-channel-name': getOtaChannel(variant, releaseTag, packageJson.version),
          },
        },
    orientation: 'default',
    icon: './assets/images/icon.png',
    scheme: isMac ? 'nekofin-mac' : 'nekofin',
    userInterfaceStyle: 'automatic',
    ios: {
      buildNumber: resolveIosBuildNumber(process.env.NEKOFIN_IOS_BUILD_NUMBER),
      icon: './assets/images/nekofin.icon',
      supportsTablet: true,
      bundleIdentifier: isMac ? 'com.lonzzi.nekofin.mac' : getUniqueIdentifier(),
      infoPlist: {
        LSApplicationQueriesSchemes: ['altstore', 'livecontainer'],
        UIViewControllerBasedStatusBarAppearance: true,
        NSAppTransportSecurity: {
          NSAllowsArbitraryLoads: true,
        },
        UIBackgroundModes: ['audio', 'fetch'],
        NSLocalNetworkUsageDescription: 'This app needs access to the internet to play media.',
      },
    },
    android: {
      package: getUniqueIdentifier(),
      adaptiveIcon: {
        foregroundImage: './assets/images/adaptive-icon.png',
        backgroundColor: '#1e1e1e',
      },
      permissions: [
        'android.permission.FOREGROUND_SERVICE',
        'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
      ],
    },
    plugins: [
      'expo-router',
      [
        'expo-localization',
        {
          supportedLocales: { ios: ['zh-Hans', 'en'], android: ['zh-Hans', 'en'] },
          supportsRTL: false,
        },
      ],
      [
        'expo-splash-screen',
        {
          image: './assets/images/splash-icon.png',
          imageWidth: 200,
          resizeMode: 'contain',
          backgroundColor: '#1e1e1e',
        },
      ],
      'expo-image',
      [
        'react-native-video',
        {
          enableNotificationControls: true,
          androidExtensions: {
            useExoplayerRtsp: false,
            useExoplayerSmoothStreaming: false,
            useExoplayerHls: false,
            useExoplayerDash: false,
          },
        },
      ],
      [
        'expo-screen-orientation',
        {
          initialOrientation: 'DEFAULT',
        },
      ],
      [
        'expo-sqlite',
        {
          enableFTS: true,
          useSQLCipher: true,
          android: {
            enableFTS: false,
            useSQLCipher: false,
          },
        },
      ],
      [
        'expo-build-properties',
        {
          ios: {
            buildReactNativeFromSource: true,
            reactNativeReleaseLevel: 'stable',
            deploymentTarget: '16.4',
            enableSceneSupport: true,
          },
          android: {
            reactNativeReleaseLevel: 'stable',
            useAndroidX: true,
            usesCleartextTraffic: true,
          },
        },
      ],
      'expo-font',
      'expo-status-bar',
      ['expo-navigation-bar', { enforceContrast: false }],
      'expo-web-browser',
      [
        './plugins/withAbiFilters',
        {
          abiFilters: ['arm64-v8a'],
        },
      ],
      './plugins/withGradleJvmArgs',
      './plugins/withAndroidPip',
      ['./plugins/withDrawableAssets', './assets/drawables'],
      [
        './plugins/withIosImageAssets',
        ['./assets/icons/jellyfin-icon--color-on-light.png', './assets/icons/emby.svg'],
      ],
      'expo-mpv',
      ...(isMac ? ['./plugins/withMacCatalyst'] : []),
    ],
    experiments: {
      typedRoutes: true,
    },
    extra: {
      appVariant: isMac ? 'macos' : variant,
      ...(releaseTag ? { releaseTag } : {}),
      router: {},
      eas: {
        projectId: 'b00bc9a1-4286-4cdc-ba7e-fb321575a32b',
      },
    },
    owner: 'lonzzi',
  };
};
