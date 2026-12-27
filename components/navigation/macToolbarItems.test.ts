import { describe, expect, it, vi } from 'vitest';

import { macToolbarItems } from './macToolbarItems';

describe('Mac window toolbar', () => {
  it('keeps detail actions in order across both sides and nested menus', () => {
    const back = vi.fn();
    const sidebar = vi.fn();
    const favorite = vi.fn();
    const share = vi.fn();
    const { leading, trailing, actions } = macToolbarItems(
      [
        { type: 'button', label: 'Back', onPress: back },
        { type: 'button', label: 'Sidebar', onPress: sidebar },
      ],
      [
        {
          type: 'button',
          label: '',
          accessibilityLabel: 'Favorite',
          icon: { type: 'sfSymbol', name: 'heart' },
          onPress: favorite,
        },
        {
          type: 'menu',
          label: 'More',
          menu: {
            items: [
              { type: 'action', label: 'Unavailable', hidden: true, onPress: vi.fn() },
              {
                type: 'submenu',
                label: 'Group',
                inline: true,
                items: [{ type: 'action', label: 'Share', onPress: share }],
              },
            ],
          },
        },
      ],
    );
    expect(leading.map(({ action }) => action)).toEqual([0, 1]);
    expect(trailing[0]).toMatchObject({ action: 2, symbol: 'heart', title: 'Favorite' });
    expect(trailing[1].children).toMatchObject([
      { inline: true, children: [{ title: 'Share', action: 3 }] },
    ]);
    expect(actions).toEqual([back, sidebar, favorite, share]);
  });

  it('keeps the avatar, account selection, and disabled state without serializing handlers', () => {
    const { actions, trailing } = macToolbarItems(
      [],
      [
        {
          type: 'menu',
          label: 'Account',
          icon: { type: 'image', source: { uri: 'file:///avatar.png' } },
          menu: {
            items: [
              {
                type: 'action',
                label: 'Server',
                description: 'Account',
                state: 'on',
                disabled: true,
                onPress: vi.fn(),
              },
            ],
          },
        },
      ],
    );
    expect(trailing[0]).toMatchObject({
      imageUri: 'file:///avatar.png',
      children: [
        { title: 'Server', subtitle: 'Account', disabled: true, selected: true, action: 0 },
      ],
    });
    expect(actions).toHaveLength(1);
    expect(trailing[0].children?.[0]).not.toHaveProperty('onPress');
  });
});
