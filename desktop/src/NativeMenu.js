import { useAppTheme } from '@/lib/theme';
import { useEffect, useRef } from 'react';
import { TurboModuleRegistry } from 'react-native';

import { toast, useDesktop } from './runtime';

export const flyout = TurboModuleRegistry.getEnforcing('NekofinMenuFlyout');

// Measure Fabric triggers in window DIPs. A context menu can supply the pointer
// position instead. Keep callbacks in the screen that owns the menu.
export function useNativeMenu() {
  const anchor = useRef(null);
  const open = useRef(false);
  const { artwork } = useDesktop();
  const theme = useAppTheme();
  useEffect(
    () => () => {
      if (open.current) flyout.hide(false);
    },
    [],
  );

  function show(items, onSelect, at) {
    if (!items.length || open.current) return;
    async function present(x, y, width, height) {
      if (!anchor.current || open.current) return;
      open.current = true;
      let id;
      try {
        id = await flyout.show(items, x, y, width, height, true, artwork || theme.isDark, false);
      } catch {
        toast.error('无法打开菜单');
      } finally {
        open.current = false;
      }
      if (anchor.current && id) onSelect(id);
    }
    if (at && Number.isFinite(at.clientX) && Number.isFinite(at.clientY)) {
      void present(at.clientX, at.clientY, 1, 1);
    } else anchor.current?.measureInWindow(present);
  }
  return { anchor, show };
}
