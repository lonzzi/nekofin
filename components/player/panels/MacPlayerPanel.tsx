import { useTranslation } from '@/lib/i18n';
import { useAppTheme } from '@/lib/theme';
import { Button, Divider, Host, HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  buttonStyle,
  font,
  frame,
  labelStyle,
  lineLimit,
  padding,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { Pressable, StyleSheet, View } from 'react-native';

import { usePlayer } from '../PlayerContext';
import { MacPlayerList } from './MacPlayerList';
import type { PlayerPanelHostProps } from './playerPanelPresentation';

// Keep the player in the same window and event loop while browsing on Catalyst.
// A presented sheet or a tracking menu interrupts the live video controls.
export function MacPlayerPanel({
  visible,
  title,
  children,
  onBack,
  onDismiss,
  testID = 'player-panel-host',
}: PlayerPanelHostProps) {
  const { t: tr } = useTranslation();
  const theme = useAppTheme();
  const {
    panels: { active },
  } = usePlayer();
  const menu = active?.key === 'menu' ? active : undefined;
  const closeLabel = tr('common.closeTitle', { title });
  return (
    <View
      accessibilityViewIsModal={visible}
      accessibilityElementsHidden={!visible}
      pointerEvents={visible ? 'auto' : 'none'}
      style={[styles.overlay, !visible && styles.hidden]}
      onAccessibilityEscape={visible ? onDismiss : undefined}
    >
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onDismiss} />
      <View
        style={[
          styles.panel,
          { backgroundColor: theme.colors.backgroundGrouped, borderColor: theme.colors.separator },
          menu && {
            width: 350,
            height:
              68 + menu.actions.reduce((size, action) => size + (action.subtitle ? 68 : 48), 0),
          },
        ]}
      >
        <Host
          style={styles.host}
          colorScheme={theme.colorScheme}
          testID={testID}
          modifiers={[tint(theme.colors.tint)]}
        >
          <VStack
            spacing={0}
            modifiers={[frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'top' })]}
          >
            <HStack spacing={10} modifiers={[padding({ horizontal: 14, vertical: 10 })]}>
              {onBack ? (
                <Button
                  systemImage="chevron.backward"
                  label={tr('common.back')}
                  onPress={onBack}
                  modifiers={[
                    buttonStyle('borderless'),
                    labelStyle('iconOnly'),
                    accessibilityLabel(tr('common.goBack')),
                  ]}
                />
              ) : null}
              <Text modifiers={[font({ textStyle: 'headline' }), lineLimit(1)]}>{title}</Text>
              <Spacer />
              <Button
                label={tr('common.close')}
                systemImage="xmark"
                onPress={onDismiss}
                modifiers={[
                  buttonStyle('bordered'),
                  labelStyle('iconOnly'),
                  accessibilityLabel(closeLabel),
                ]}
              />
            </HStack>
            <Divider />
            {children ?? <MacPlayerList />}
          </VStack>
        </Host>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    paddingTop: 54,
    paddingBottom: 86,
    paddingHorizontal: 16,
    zIndex: 20,
  },
  panel: {
    width: 464,
    height: '100%',
    maxWidth: '100%',
    maxHeight: '100%',
    borderRadius: 18,
    borderCurve: 'continuous',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  hidden: { opacity: 0 },
  host: { flex: 1 },
});
