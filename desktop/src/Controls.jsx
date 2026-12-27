import { SettingsGroup } from '@/components/ui/SettingsGroup';
import { useAppTheme } from '@/lib/theme';
import React from 'react';
import { Text as Label, Pressable, ScrollView, TurboModuleRegistry, View } from 'react-native';

import { t } from './platform';

const glyphs = {
  'chevron-back': '\uE76B',
  'play.fill': '\uF5B0',
  'pause.fill': '\uE769',
  'forward.end.fill': '\uE893',
  'backward.end.fill': '\uE892',
  'chatbubble-ellipses-outline': '\uE8F2',
  'text-outline': '\uE8D2',
  close: '\uE711',
  'albums-outline': '\uE8FD',
  'options-outline': '\uE9E9',
  'server-outline': '\uEDA2',
  'information-circle-outline': '\uE946',
  'volume-high': '\uE767',
  'volume-mute': '\uE74F',
  expand: '\uE740',
  contract: '\uE73F',
  wifi: '\uE701',
  cellular: '\uE870',
  link: '\uE839',
  'chevron-down': '\uE70D',
  'settings-outline': '\uE713',
  'people-outline': '\uE716',
  person: '\uE77B',
  play: '\uE768',
  'chevron-forward': '\uE76C',
  checkmark: '\uE73E',
  'eye-outline': '\uE7B3',
  'eye-off-outline': '\uED1A',
  search: '\uE721',
  'favorite-border': '\uEB51',
  'video.fill': '\uE8B2',
  movie: '\uE8B2',
  dns: '\uEDA2',
  'server.rack': '\uEDA2',
  'externaldrive.connected.to.line.below': '\uEDA2',
};
export function IconSymbol({ name, size, color, style }) {
  if (name === 'text-outline')
    return <Label style={{ fontSize: size, fontWeight: '400', color }}>Aa</Label>;
  if (name === 'gobackward' || name === 'goforward') {
    // Use the two directions directly. The shared replay glyph's mirror
    // transform would also move the glyph relative to the seconds label.
    return (
      <View
        pointerEvents="none"
        style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
      >
        <Label
          accessible={false}
          style={{
            fontFamily: 'Segoe UI Symbol',
            fontSize: size * 1.48,
            width: size * 1.8,
            color,
            textAlign: 'center',
            top: -size * 0.14,
          }}
        >
          {name === 'gobackward' ? '↺' : '↻'}
        </Label>
      </View>
    );
  }
  return (
    <View
      pointerEvents="none"
      style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}
    >
      <Label
        accessible={false}
        style={{
          fontFamily: 'Segoe Fluent Icons',
          fontSize: size,
          width: size + 6,
          color,
          textAlign: 'center',
        }}
      >
        {glyphs[name] ?? '\uE8B2'}
      </Label>
    </View>
  );
}
export default IconSymbol;

// Only the layout primitives used by the shared server picker and form button.
export function Host({ children, style }) {
  return <View style={style}>{children}</View>;
}
export const Column = Host;
export const RNHostView = Host;
export const FieldGroup = { Section: SettingsGroup, SectionHeader: Host };
export function Text({ textStyle, children }) {
  return <Label style={textStyle}>{children}</Label>;
}
export function Row({ children, spacing }) {
  return (
    <View style={{ flexDirection: 'row', gap: spacing, alignItems: 'center' }}>{children}</View>
  );
}
export function Button({ children, style, onPress, disabled, variant }) {
  const theme = useAppTheme();
  const backgroundColor =
    variant === 'text' ? 'transparent' : disabled ? theme.colors.surfaceMuted : theme.colors.tint;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        style,
        {
          borderRadius: theme.radius.md,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      {children}
    </Pressable>
  );
}
export const useNativeState = (value) => value;
export const randomUUID = () => TurboModuleRegistry.getEnforcing('NekofinSettingsForm').newId();
export function PlayProgress({ style, progressPercent }) {
  return <View pointerEvents="none" style={[style, { width: progressPercent + '%' }]} />;
}
export function DetailPlaybackControlsPlaceholder() {
  const theme = useAppTheme();
  return (
    <View
      style={{
        height: theme.sizes.controlLg,
        borderRadius: theme.radius.pill,
        backgroundColor: theme.colors.surfaceMuted,
      }}
    />
  );
}
export function DetailPlaybackControls({ item }) {
  const { PlayButton } = require('@/components/detail-view/common');
  return <PlayButton item={item} />;
}
export function OverviewSheet({ overview, isPresented, onDismiss }) {
  const theme = useAppTheme();
  if (!isPresented) return null;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <ScrollView style={{ maxHeight: 400 }}>
        <Label selectable style={[theme.typography.body, { color: theme.colors.text }]}>
          {overview}
        </Label>
      </ScrollView>
      <Pressable onPress={onDismiss}>
        <Label style={{ color: theme.colors.tint }}>{t('common.close')}</Label>
      </Pressable>
    </View>
  );
}
