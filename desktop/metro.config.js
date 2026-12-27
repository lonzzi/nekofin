const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const path = require('node:path');

const root = path.resolve(__dirname, '..');
const modules = path.join(__dirname, 'node_modules');
const defaults = getDefaultConfig(__dirname);

// Keep all shared screens and data access in the parent app. Resolve mobile
// native bindings from the Windows host for both relative and @/ imports.
const bindings = {
  '@/lib/utils': 'utils',
  '@/lib/i18n': 'platform',
  '@/lib/i18n/index': 'platform',
  '@/lib/toast': 'runtime',
  '@/lib/contexts/MediaServerContext': 'runtime',
  '@/lib/contexts/ThemePreferenceContext': 'Preferences',
  '@/lib/i18n/LanguageProvider': 'Preferences',
  '@/hooks/usePictureInPicture': 'Preferences',
  '@/hooks/useCustomSubtitleFonts': 'Preferences',
  '@/modules/playback-cache': 'Preferences',
  'expo-crypto': 'Controls',
  '@/hooks/useAppNavigation': 'runtime',
  '@/hooks/performance/useTracedRouter': 'runtime',
  '@/hooks/useRefetchOnScreenFocus': 'runtime',
  '@/hooks/useScreenTransitionReady': 'runtime',
  '@/components/home/CarouselHeader': 'Carousel',
  '@/components/ParallaxScrollView': 'Carousel',
  '@/components/home/AccountMenu': 'AccountMenu',
  '@/modules/toolbar-avatar': 'AccountMenu',
  '@/components/navigation/HeaderToolbar': 'Menu',
  '@/components/navigation/nativeToolbarIcons': 'Menu',
  '@/components/ui/NativeSettings': 'NativeSettings',
  '@/components/ui/IconSymbol': 'Controls',
  '@/components/ui/ContextMenu': 'Menu',
  '@/components/ui/MenuView': 'Menu',
  '@/components/detail-view/OverviewSheet': 'Controls',
  '@/components/detail-view/PlayProgress': 'Controls',
  '@/components/detail-view/DetailPlaybackControls': 'Controls',
  '@/components/player/GestureHandler': 'PlayerActions',
  '@/components/player/Bullet': 'Danmaku',
  '@/lib/storage': 'PlayerSettings',
  'react-native-mmkv': 'PlayerSettings',
  '@/components/player/panels/DanmakuSearchPanel': 'PlayerPanels',
  '@/components/player/panels/EpisodePanel': 'PlayerPanels',
  '@/components/player/SeekPreview': 'PlayerActions',
  '@/components/player/panels/PlayerPanelHost': 'PlayerPanels',
  '@/components/player/usePlaybackCache': 'PlayerBindings',
  '@/hooks/useCurrentTime': 'PlayerBindings',
  'expo-haptics': 'PlayerBindings',
  '@/components/player/PlayerStatus': 'PlayerBindings',
  '@/components/player/useOverlayInsets': 'PlayerBindings',
  'react-native-reanimated': 'PlayerBindings',
  'react-native-worklets': 'PlayerBindings',
  'react-native-gesture-handler': 'PlayerBindings',
  '@expo/vector-icons/Ionicons': 'Controls',
  '@expo/vector-icons/MaterialIcons': 'Controls',
  '@expo/ui': 'Controls',
  'expo-image': 'Images',
  'expo-linear-gradient': 'Images',
  '@react-native-masked-view/masked-view': 'Images',
  'expo-blur': 'Images',
  'expo-glass-effect': 'Images',
  'expo-router/react-navigation': 'runtime',
  'expo-router': 'Router',
  'expo-web-browser': 'Router',
  'react-native-safe-area-context': 'runtime',
};

// These imports are only used inside iOS/Android branches of shared modules.
const mobileOnly = new Set([
  'expo',
  '@expo/ui/jetpack-compose',
  '@expo/ui/swift-ui',
  '@expo/ui/swift-ui/modifiers',
  'react-native-screens/experimental',
]);

/**
 * Metro configuration
 * https://facebook.github.io/metro/docs/configuration
 *
 * @type {import('metro-config').MetroConfig}
 */

const config = {
  cacheVersion: require('node:crypto')
    .createHash('sha256')
    .update(process.env.EXPO_PUBLIC_DANDANPLAY_API_URL ?? '')
    .update(
      require('node:fs').existsSync(path.join(root, '.env.local'))
        ? require('node:fs').readFileSync(path.join(root, '.env.local'))
        : '',
    )
    .digest('hex'),
  watchFolders: ['lib', 'services', 'constants', 'assets', 'components', 'hooks', 'app'].map(
    (dir) => path.join(root, dir),
  ),
  resolver: {
    blockList: [
      /[/\\]desktop[/\\]windows[/\\]/,
      /[/\\]react-native-windows[/\\](build|target)[/\\]/,
    ],
    nodeModulesPaths: [modules],
    resolveRequest(context, name, platform) {
      const id = name.startsWith('.')
        ? '@/' +
          path
            .relative(root, path.resolve(path.dirname(context.originModulePath), name))
            .split(path.sep)
            .join('/')
        : name;
      if (mobileOnly.has(name)) return { type: 'empty' };
      if (
        context.originModulePath.endsWith('PlayerActionBar.tsx') &&
        id === '@/components/ui/MenuView'
      ) {
        name = path.resolve(__dirname, 'src/PlayerMenu');
      } else if (
        context.originModulePath.endsWith('DanmakuPanel.tsx') &&
        ['@/components/ui/SettingsVisual', '@/components/ui/NativeSettings'].includes(id)
      ) {
        name = path.resolve(__dirname, 'src/PlayerPanels');
      } else if (Object.hasOwn(bindings, id)) {
        name = path.resolve(__dirname, 'src', bindings[id]);
      } else if (name.startsWith('@/')) {
        name = path.resolve(root, name.slice(2));
      } else if (!context.originModulePath.startsWith(__dirname + path.sep)) {
        // Resolve packages from the desktop lockfile even after a mobile bun install.
        context = { ...context, disableHierarchicalLookup: true };
      }
      const resolve = defaults.resolver.resolveRequest ?? context.resolveRequest;
      return resolve(context, name, platform);
    },
  },
  transformer: {
    getTransformOptions: async () => ({
      transform: {
        experimentalImportSupport: false,
        inlineRequires: true,
      },
    }),
  },
};

module.exports = mergeConfig(defaults, config);
