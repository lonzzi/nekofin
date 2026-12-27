import { useAppTheme } from '@/lib/theme';
import React, { Children, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useNativeMenu } from './NativeMenu';
import { useDesktop } from './runtime';

function useActionMenu() {
  const { anchor, show } = useNativeMenu();
  return {
    anchor,
    choose(actions, at) {
      const items = actions.map(({ title, disabled, destructive }, i) => ({
        id: String(i),
        title,
        attributes: { disabled: !!disabled },
        separator: !!destructive,
      }));
      show(items, (id) => actions[id]?.onPress?.(), at);
    },
  };
}
export function MenuView({
  children,
  style,
  actions,
  onPressAction,
  title,
  accessibilityLabel,
  testID,
}) {
  const { anchor, show } = useNativeMenu();
  const open = () => show(actions, (event) => onPressAction({ nativeEvent: { event } }));
  return (
    <Pressable
      ref={anchor}
      testID={testID}
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityRole="button"
      onPress={open}
      style={style}
    >
      <View pointerEvents="none">{children}</View>
    </Pressable>
  );
}
export function Trigger({ children }) {
  return children;
}
export function Root({ children }) {
  const { anchor, choose } = useActionMenu();
  const secondary = useRef(false);
  const slots = Children.toArray(children);
  const trigger = slots.find((child) => child.type === Trigger);
  const content = slots.find((child) => child.type === Content);
  const contextMenu = (event) => {
    if (!secondary.current) return;
    secondary.current = false;
    const actions = Children.toArray(content?.props.children)
      .map((child) => ({
        title: Children.toArray(child.props.children).find((part) => part.type === ItemTitle)?.props
          .children,
        onPress: child.props.onSelect,
        destructive: child.props.destructive,
      }))
      .filter((action) => action.title);
    choose(actions, event.nativeEvent);
  };
  return (
    // RNW sends a touch sequence after every pointer press, including right
    // clicks. Capture only that sequence before a nested Pressable can open.
    <View
      ref={anchor}
      collapsable={false}
      onPointerDown={({ nativeEvent }) => {
        secondary.current = nativeEvent.button === 2;
      }}
      onStartShouldSetResponderCapture={() => secondary.current}
      onPointerCancel={() => {
        secondary.current = false;
      }}
      onPointerUp={contextMenu}
    >
      {trigger}
    </View>
  );
}
// Nonvisual action descriptors are consumed by Root or HeaderMenu.
export function Content() {
  return null;
}
export function ItemTitle() {
  return null;
}
export {
  Content as Item,
  Content as ItemIcon,
  Content as HeaderLabel,
  Content as HeaderMenuAction,
};

export function HeaderToolbar({ children }) {
  const theme = useAppTheme();
  const { screen, media, artwork } = useDesktop();
  if (screen === 'servers' && !media.currentServer) return null;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'flex-end',
        position: 'absolute',
        right: theme.spacing.page,
        zIndex: 4,
        gap: theme.spacing.md,
        ...(artwork
          ? {
              top: 44,
              paddingHorizontal: theme.spacing.sm,
              borderRadius: 22,
              backgroundColor: 'rgba(15,16,20,0.60)',
            }
          : { top: 0, height: 42 }),
      }}
    >
      {children}
    </View>
  );
}
export function HeaderButton({ anchor, children, accessibilityLabel, disabled, onPress }) {
  const theme = useAppTheme();
  const { artwork } = useDesktop();
  return (
    <Pressable
      ref={anchor}
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed, hovered }) => ({
        padding: theme.spacing.sm,
        borderRadius: 6,
        backgroundColor:
          !disabled && (hovered || pressed) ? 'rgba(128,128,128,0.15)' : 'transparent',
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <Text
        style={[
          theme.typography.body,
          { color: disabled ? theme.colors.textSecondary : artwork ? 'white' : theme.colors.tint },
        ]}
      >
        {children ?? accessibilityLabel}
      </Text>
    </Pressable>
  );
}
export function HeaderMenu({ children, accessibilityLabel }) {
  const { anchor, choose } = useActionMenu();
  function collect(nodes) {
    return Children.toArray(nodes).flatMap(({ props }) =>
      props.inline
        ? collect(props.children)
        : props.onPress
          ? [{ ...props, title: props.children }]
          : [],
    );
  }
  return (
    <HeaderButton anchor={anchor} onPress={() => choose(collect(children))}>
      {accessibilityLabel}
    </HeaderButton>
  );
}
export const getNativeToolbarIcon = (key) => key;
export const getServerMenuIcon = (type) => type;
export const DETAIL_MORE_MENU_ICONS = { more: 'more', external: 'external', share: 'share' };
