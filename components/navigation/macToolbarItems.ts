import type { NativeStackHeaderItem, NativeStackHeaderItemMenu } from 'expo-router';

type MenuItem = NativeStackHeaderItemMenu['menu']['items'][number];
export type ToolbarEntry = {
  title: string;
  subtitle?: string;
  symbol?: string;
  imageUri?: string;
  action?: number;
  selected?: boolean;
  disabled?: boolean;
  inline?: boolean;
  children?: ToolbarEntry[];
};

function toolbarIcon(icon: NativeStackHeaderItemMenu['icon']) {
  if (icon?.type === 'sfSymbol') return { symbol: icon.name };
  if (icon?.type === 'image' && typeof icon.source === 'object' && 'uri' in icon.source) {
    return { imageUri: icon.source.uri };
  }
  return {};
}

/** Keep handlers in React, and send only the current page's commands to AppKit. */
export function macToolbarItems(left: NativeStackHeaderItem[], right: NativeStackHeaderItem[]) {
  const actions: (() => void)[] = [];
  const add = (onPress: () => void) => actions.push(onPress) - 1;

  function menu(items: MenuItem[]): ToolbarEntry[] {
    return items.flatMap((item): ToolbarEntry[] => {
      const shared = { title: item.label, ...toolbarIcon(item.icon) };
      if (item.type === 'submenu')
        return [{ ...shared, inline: item.inline, children: menu(item.items) }];
      if (item.hidden) return [];
      return [
        {
          ...shared,
          action: add(item.onPress),
          subtitle: item.description,
          selected: item.state === 'on',
          disabled: item.disabled,
        },
      ];
    });
  }

  function entries(items: NativeStackHeaderItem[]) {
    const result: ToolbarEntry[] = [];
    for (const item of items) {
      if (item.type !== 'button' && item.type !== 'menu') continue;
      const shared = {
        title: item.accessibilityLabel || item.label,
        disabled: item.disabled,
        ...toolbarIcon(item.icon),
      };
      if (item.type === 'button') result.push({ ...shared, action: add(item.onPress) });
      else result.push({ ...shared, children: menu(item.menu.items) });
    }
    return result;
  }
  return { leading: entries(left), trailing: entries(right), actions };
}
