import { usePlayer } from '@/components/player/PlayerContext';
import React, { useEffect, useRef } from 'react';
import { Pressable, View } from 'react-native';

import { flyout } from './NativeMenu';
import { useDesktop } from './runtime';

export function useMenuAnchor() {
  const anchor = useRef(null);
  const { showPlayerMenu } = useDesktop();
  const open = (items, onSelect) => {
    anchor.current?.measureInWindow((x, y, width, height) => {
      if (anchor.current) showPlayerMenu({ items, x, y, width, height, onSelect });
    });
  };
  return { anchor, open };
}

// Keep the iPad action tree and dispatch IDs. Only the gesture settings and
// desktop-specific commands differ on Windows.
export function MenuView({ children, style, actions, onPressAction, accessibilityLabel, testID }) {
  const { anchor, open } = useMenuAnchor();
  const {
    playback: p,
    controls: { fullScreen },
  } = usePlayer();
  if (testID === 'player-quality-menu' && !p.currentItem) return null;
  const show = () => {
    let items = actions;
    if (testID === 'player-playback-menu') {
      items = [
        ...actions.filter(
          (item) => !item.subactions?.some((sub) => sub.id?.startsWith('playback:gesture:')),
        ),
        {
          id: 'windows:mute',
          title: p.muted ? '取消静音' : '静音',
          glyph: p.muted ? '\uE767' : '\uE74F',
          separator: true,
        },
        {
          id: 'windows:fullscreen',
          title: fullScreen.label,
          subtitle: 'F11',
          glyph: fullScreen.active ? '\uE73F' : '\uE740',
        },
      ];
    }
    open(items, (id) => {
      if (id === 'windows:mute') p.command('mute', p.muted ? 0 : 1);
      else if (id === 'windows:fullscreen') fullScreen.onToggle();
      else onPressAction({ nativeEvent: { event: id } });
    });
  };
  return (
    <Pressable
      ref={anchor}
      style={style}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={show}
    >
      <View pointerEvents="none">{children}</View>
    </Pressable>
  );
}

export function usePlayerMenu(menu, onDismiss, notify) {
  useEffect(() => {
    if (!menu) return;
    let active = true;
    const { items, x, y, width, height, onSelect } = menu;
    flyout.show(items, x, y, width, height, false, true, true).then(
      (id) => {
        if (!active) return;
        onDismiss();
        if (id) onSelect(id);
      },
      () => {
        if (!active) return;
        onDismiss();
        notify('无法打开播放器菜单');
      },
    );
    return () => {
      active = false;
      flyout.hide(true);
    };
  }, [menu, onDismiss, notify]);
}
