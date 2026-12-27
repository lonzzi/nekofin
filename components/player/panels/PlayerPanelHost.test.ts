import { createElement, type PropsWithChildren } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

import type { PlayerPanelHostProps } from './playerPanelPresentation';

const platform = vi.hoisted(() => ({ mac: true, version: '17.0' }));
vi.mock('@/lib/platform', () => ({
  get isMacCatalyst() {
    return platform.mac;
  },
}));
vi.mock('react-native', () => ({
  Platform: {
    get Version() {
      return platform.version;
    },
  },
  StyleSheet: { absoluteFill: {} },
}));
vi.mock('@/lib/i18n', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/lib/theme', () => ({ useAppTheme: () => ({ colors: {} }) }));
vi.mock('expo', () => ({
  requireNativeView:
    (_module: string, name: string) =>
    ({ children }: PropsWithChildren) =>
      createElement('aside', { id: name }, children),
}));
vi.mock('@expo/ui/swift-ui', () => {
  const container = ({ children }: PropsWithChildren) => children;
  return {
    Host: ({ pointerEvents, children }: PropsWithChildren<{ pointerEvents: string }>) =>
      createElement('div', { 'data-events': pointerEvents }, children),
    BottomSheet: ({ children }: PropsWithChildren) => createElement('dialog', null, children),
    Group: container,
    NavigationStack: container,
    Toolbar: Object.assign(({ children }: PropsWithChildren) => children, { Content: container }),
    ToolbarItem: container,
    Button: () => null,
    ZStack: container,
  };
});
vi.mock('@expo/ui/swift-ui/modifiers', () => ({
  accessibilityHidden: vi.fn(),
  accessibilityLabel: vi.fn(),
  createModifier: vi.fn(),
  labelStyle: vi.fn(),
  navigationBarTitleDisplayMode: vi.fn(),
  navigationTitle: vi.fn(),
  opacity: vi.fn(),
  presentationBackground: vi.fn(),
  presentationDetents: vi.fn(),
  presentationDragIndicator: vi.fn(),
  scrollEdgeEffectStyle: vi.fn(),
  tint: vi.fn(),
  zIndex: vi.fn(),
}));

async function render(mac: boolean, version: string, page?: PlayerPanelHostProps['page']) {
  platform.mac = mac;
  platform.version = version;
  vi.resetModules();
  const { PlayerPanelHost } = await import('./PlayerPanelHost.ios');
  return renderToStaticMarkup(
    createElement(PlayerPanelHost, {
      visible: !!page,
      page,
      title: 'Panel',
      pages: { episodes: 'list', danmaku: 'settings', danmakuSearch: 'search' },
      onDismiss: vi.fn(),
    }),
  );
}

it('keeps both Catalyst pages mounted without capturing input or mounting search when closed', async () => {
  const closed = await render(true, '17.0');
  expect(closed).toContain('data-events="none"');
  expect(closed).toContain('<aside id="PlayerInspector">listsettings</aside>');
  const episodes = await render(true, '26.1', 'episodes');
  expect(episodes).toContain('data-events="auto"');
  expect(episodes).toContain('<aside id="PlayerInspector">listsettings</aside>');
  expect(await render(true, '26.1', 'danmakuSearch')).toContain('listsettingssearch');
});

it.each([
  [false, '26.1'],
  [true, '16.4'],
] as const)(
  'presents only the requested sheet page on Catalyst=%s version=%s',
  async (mac, version) => {
    expect(await render(mac, version, 'danmaku')).toContain('<dialog>settings</dialog>');
  },
);
