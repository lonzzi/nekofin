import { AvatarImage } from '@/components/AvatarImage';
import React, { Children } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useNativeMenu } from './NativeMenu';

// RNW can render a remote avatar directly inside the shared circular button.
export const getCachedToolbarAvatar = (uri) => uri;
export const getToolbarAvatar = async (uri) => uri;

export function AccountToolbar({ children }) {
  return <View style={styles.toolbar}>{children}</View>;
}

export function AccountMenuAction() {
  return null;
}

// HomeAccountMenu owns the iPad action tree, checked accounts and navigation.
// Keep callbacks in React. WinUI receives only menu text and opaque action ids.
function menuItems(nodes, callbacks) {
  const items = [];
  Children.forEach(nodes, (child) => {
    if (!child) return;
    const { inline, title, children, disabled, onPress, subtitle, isOn } = child.props;
    if (child.type === AccountMenu) {
      const subactions = menuItems(children, callbacks);
      if (inline) {
        if (items.length) items.push({ separator: true });
        items.push(...subactions);
      } else {
        items.push({ title, subactions, separator: items.length > 0 });
      }
    } else if (onPress) {
      const id = String(callbacks.length);
      callbacks.push(onPress);
      const item = { id, title: children };
      if (subtitle) item.subtitle = subtitle;
      if (typeof isOn === 'boolean') item.state = isOn ? 'on' : 'off';
      if (disabled) item.attributes = { disabled: true };
      items.push(item);
    }
  });
  return items;
}

export function AccountMenu({ children, icon, disabled, accessibilityLabel }) {
  const { anchor, show } = useNativeMenu();
  const open = () => {
    const callbacks = [];
    show(menuItems(children, callbacks), (id) => callbacks[id]?.());
  };
  return (
    <Pressable
      ref={anchor}
      testID="home-account-menu"
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={open}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <View pointerEvents="none">
        <AvatarImage avatarUri={icon?.uri} style={styles.avatar} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  toolbar: { position: 'absolute', top: 40, right: 16, zIndex: 20 },
  button: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: 'rgba(15,16,20,0.55)',
  },
  avatar: { width: 36, height: 36, borderRadius: 18, overflow: 'hidden' },
  pressed: { opacity: 0.7 },
});
