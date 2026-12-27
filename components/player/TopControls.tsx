import { useTracedRouter } from '@/hooks/performance/useTracedRouter';
import { useAppNavigation } from '@/hooks/useAppNavigation';
import { useTranslation } from '@/lib/i18n';
import { isDesktop, isMacCatalyst } from '@/lib/platform';
import Ionicons from '@expo/vector-icons/Ionicons';
import { requireNativeView } from 'expo';
import { Pressable, StyleSheet, Text, View, type ViewProps } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePlayer } from './PlayerContext';
import { PlayerGlassSurface } from './PlayerGlassSurface';
import { PlayerStatus } from './PlayerStatus';
import { useOverlayInsets } from './useOverlayInsets';

const MacPlayerToolbar = isMacCatalyst
  ? requireNativeView<
      ViewProps & {
        playerTitle: string;
        onMouseMove: () => void;
        onMenuTracking: (event: { nativeEvent: { active: boolean } }) => void;
        backLabel: string;
        controlsVisible: boolean;
        onBack: () => void;
      }
    >('NativeLayout', 'PlayerToolbarView')
  : null;

export function TopControls() {
  const router = useTracedRouter('player-top-controls');
  const goToDestination = useAppNavigation();
  const { t: tr } = useTranslation();
  const {
    lifecycle,
    playback: { title },
    controls,
    panels,
  } = usePlayer();

  const handleBackPress = () => {
    if (lifecycle.window) return lifecycle.window.close();
    if (router.canGoBack()) {
      router.back();
      return;
    }

    goToDestination('servers');
  };

  if (!MacPlayerToolbar) return <OverlayTopControls onBack={handleBackPress} />;

  const { showControls, isLocked, isPanelOpen } = controls;
  const handleMouseMove = () => {
    if (isLocked || isPanelOpen || controls.isDragging) return;
    if (showControls) controls.hideControlsWithDelay();
    else controls.setShowControls(true);
  };

  return (
    <MacPlayerToolbar
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      playerTitle={title}
      onMouseMove={handleMouseMove}
      onMenuTracking={({ nativeEvent }) => controls.setMenuTracking(nativeEvent.active)}
      backLabel={tr('common.back')}
      controlsVisible={showControls && !isLocked}
      onBack={isPanelOpen ? panels.onDismiss : handleBackPress}
    />
  );
}

function OverlayTopControls({ onBack }: { onBack: () => void }) {
  const { t: tr } = useTranslation();
  const { side, safeSideGap, topExtra, maxContentWidth } = useOverlayInsets();
  const insets = useSafeAreaInsets();
  const {
    playback: { currentItem, danmakuComments, title },
    controls: { fadeAnim, showControls },
  } = usePlayer();
  const fadeAnimatedStyle = useAnimatedStyle(() => ({
    opacity: fadeAnim.value,
  }));

  const episodeLabel =
    currentItem?.parentIndexNumber != null && currentItem.indexNumber != null
      ? `S${currentItem.parentIndexNumber} E${currentItem.indexNumber}`
      : null;
  const contextLabel = [
    currentItem?.seriesName,
    episodeLabel,
    danmakuComments.length > 0
      ? tr('danmaku.commentCount', { count: danmakuComments.length })
      : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const primaryTitle = currentItem?.name || title;
  const leftInset = Math.max(side, insets.left + safeSideGap);
  const rightInset = Math.max(side, insets.right + safeSideGap);

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.container,
        { left: leftInset, right: rightInset, top: insets.top + 10 + topExtra },
      ]}
    >
      <View pointerEvents="box-none" style={[styles.content, { maxWidth: maxContentWidth }]}>
        <PlayerGlassSurface
          contentStyle={styles.backButtonContent}
          fadeProgress={fadeAnim}
          radius={22}
          style={styles.backButtonSurface}
          surfaceStyle={styles.backButtonSurfaceInner}
          visible={showControls}
        >
          <Pressable
            accessibilityLabel={tr('common.back')}
            accessibilityRole="button"
            hitSlop={6}
            onPress={onBack}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={24} color="#fff" />
          </Pressable>
        </PlayerGlassSurface>

        {!isDesktop && (
          <>
            <Animated.View style={[styles.titleBlock, fadeAnimatedStyle]} pointerEvents="none">
              <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
                {primaryTitle}
              </Text>
              {!!contextLabel && (
                <Text style={styles.context} numberOfLines={1} ellipsizeMode="tail">
                  {contextLabel}
                </Text>
              )}
            </Animated.View>

            <PlayerStatus />
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    zIndex: 10,
  },
  content: {
    alignItems: 'center',
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 14,
    width: '100%',
  },
  backButtonSurface: {
    height: 44,
    width: 44,
  },
  backButtonSurfaceInner: {
    height: 44,
    width: 44,
  },
  backButtonContent: {
    height: 44,
    width: 44,
  },
  backButton: {
    alignItems: 'center',
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  title: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 19,
    textShadowColor: 'rgba(0,0,0,0.48)',
    textShadowOffset: { height: 1, width: 0 },
    textShadowRadius: 5,
  },
  context: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 14,
    textShadowColor: 'rgba(0,0,0,0.55)',
    textShadowOffset: { height: 1, width: 0 },
    textShadowRadius: 4,
  },
  pressed: {
    opacity: 0.62,
  },
});
