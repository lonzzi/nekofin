import { isLibraryHome } from '@/components/navigation/tabletDestinations';
import { useTabletSidebar } from '@/components/navigation/TabletSidebarContext';
import { useTranslation } from '@/lib/i18n';
import { isMacCatalyst } from '@/lib/platform';
import { requireNativeView } from 'expo';
import { Stack, useSegments } from 'expo-router';
import { Children, isValidElement, type ComponentProps, type ReactNode } from 'react';
import { StyleSheet, type NativeSyntheticEvent, type ViewProps } from 'react-native';

type Menu = ComponentProps<typeof Stack.Toolbar.Menu>;
type Action = ComponentProps<typeof Stack.Toolbar.MenuAction>;
type Entry = {
  title: string;
  subtitle?: string;
  action?: number;
  selected?: boolean;
  disabled?: boolean;
  inline?: boolean;
  children?: Entry[];
};

const LibraryToolbar = isMacCatalyst
  ? requireNativeView<
      ViewProps & {
        accountLabel: string;
        avatarUri: string;
        disabled: boolean;
        entries: Entry[];
        onSelectAction: (event: NativeSyntheticEvent<{ index: number }>) => void;
        onToggleSidebar: () => void;
        sidebarLabel: string;
      }
    >('NativeLayout', 'LibraryToolbarView')
  : null;

// Preserve the same commands, checked states and grouping as the phone menu.
// Only serializable labels and action indices cross the native view boundary.
function menuEntries(children: ReactNode, actions: (() => void)[]): Entry[] {
  const entries: Entry[] = [];
  Children.forEach(children, (child) => {
    if (isValidElement<Menu>(child) && child.type === Stack.Toolbar.Menu) {
      const { title, inline, children, hidden } = child.props;
      if (!hidden)
        entries.push({ title: title ?? '', inline, children: menuEntries(children, actions) });
    } else if (isValidElement<Action>(child) && child.type === Stack.Toolbar.MenuAction) {
      const { children, subtitle, disabled, hidden, isOn, onPress } = child.props;
      if (hidden || !onPress) return;
      entries.push({
        title: String(children),
        subtitle,
        disabled,
        selected: isOn,
        action: actions.length,
      });
      actions.push(onPress);
    }
  });
  return entries;
}

export function MacAccountToolbar({ children }: ComponentProps<typeof Stack.Toolbar>) {
  const { t } = useTranslation();
  const sidebar = useTabletSidebar();
  const segments = useSegments();
  if (!LibraryToolbar || !sidebar || !isLibraryHome(segments) || !isValidElement<Menu>(children))
    return null;
  const { icon, disabled, accessibilityLabel, children: items } = children.props;
  const avatarUri = icon && typeof icon === 'object' && 'uri' in icon ? icon.uri : '';
  const actions: (() => void)[] = [];
  const entries = menuEntries(items, actions);
  return (
    <LibraryToolbar
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      accountLabel={accessibilityLabel ?? ''}
      avatarUri={avatarUri ?? ''}
      disabled={!!disabled}
      entries={entries}
      onSelectAction={({ nativeEvent }) => actions[nativeEvent.index]?.()}
      onToggleSidebar={sidebar.toggleSidebar}
      sidebarLabel={t(
        sidebar.isCollapsed ? 'navigation.expandSidebar' : 'navigation.collapseSidebar',
      )}
    />
  );
}
