import { describe, expect, it, vi } from 'vitest';

import {
  getActivePlayerPanelRoute,
  INITIAL_PLAYER_PANEL_STATE,
  isPlayerPanelOpen,
  playerPanelReducer,
  selectPlayerMenuItem,
  type PlayerPanelRoute,
} from './playerPanelRoute';

describe('player panel route reducer', () => {
  it('opens a root panel and replaces any previously open stack', () => {
    const episodesState = playerPanelReducer(INITIAL_PLAYER_PANEL_STATE, {
      type: 'OPEN',
      route: { key: 'episodes' },
    });
    const searchState = playerPanelReducer(episodesState, {
      type: 'OPEN',
      route: { key: 'danmakuSearch' },
    });

    expect(searchState).toEqual({ stack: [{ key: 'danmakuSearch' }] });
    expect(getActivePlayerPanelRoute(searchState)).toEqual({ key: 'danmakuSearch' });
    expect(isPlayerPanelOpen(searchState)).toBe(true);
  });

  it('pushes a nested route and backs up to its parent', () => {
    const danmakuState = playerPanelReducer(INITIAL_PLAYER_PANEL_STATE, {
      type: 'OPEN',
      route: { key: 'danmaku' },
    });
    const searchState = playerPanelReducer(danmakuState, {
      type: 'PUSH',
      route: { key: 'danmakuSearch' },
    });

    expect(searchState).toEqual({
      stack: [{ key: 'danmaku' }, { key: 'danmakuSearch' }],
    });
    expect(getActivePlayerPanelRoute(searchState)).toEqual({ key: 'danmakuSearch' });
    expect(playerPanelReducer(searchState, { type: 'BACK' })).toEqual(danmakuState);
  });

  it('closes a root panel when navigating back', () => {
    const state = playerPanelReducer(INITIAL_PLAYER_PANEL_STATE, {
      type: 'OPEN',
      route: { key: 'episodes' },
    });
    const closedState = playerPanelReducer(state, { type: 'BACK' });

    expect(closedState).toBe(INITIAL_PLAYER_PANEL_STATE);
    expect(getActivePlayerPanelRoute(closedState)).toBeUndefined();
    expect(isPlayerPanelOpen(closedState)).toBe(false);
  });

  it('closes an entire nested stack explicitly', () => {
    const state = {
      stack: [{ key: 'danmaku' }, { key: 'danmakuSearch' }] as const,
    };

    expect(playerPanelReducer(state, { type: 'CLOSE' })).toBe(INITIAL_PLAYER_PANEL_STATE);
  });

  it('supports pushing the first route without mutating the initial state', () => {
    const state = playerPanelReducer(INITIAL_PLAYER_PANEL_STATE, {
      type: 'PUSH',
      route: { key: 'danmakuSearch' },
    });

    expect(state).toEqual({ stack: [{ key: 'danmakuSearch' }] });
    expect(INITIAL_PLAYER_PANEL_STATE).toEqual({ stack: [] });
  });
});

describe('player menu selection', () => {
  it('opens a submenu, supports back, and closes before dispatching a selection', () => {
    const events: string[] = [];
    const menu: PlayerPanelRoute = {
      key: 'menu',
      title: 'Tracks',
      actions: [{ title: 'Audio', subactions: [{ title: 'Japanese', id: 'track:audio:8' }] }],
      onSelect: (id) => events.push(id),
    };
    let state = playerPanelReducer(INITIAL_PLAYER_PANEL_STATE, { type: 'OPEN', route: menu });
    const push = (route: PlayerPanelRoute) => {
      state = playerPanelReducer(state, { type: 'PUSH', route });
    };
    const close = () => {
      state = playerPanelReducer(state, { type: 'CLOSE' });
      events.push('closed');
    };
    selectPlayerMenuItem(menu, 0, push, close);
    const submenu = getActivePlayerPanelRoute(state);
    expect(submenu).toMatchObject({ key: 'menu', title: 'Audio' });
    expect(getActivePlayerPanelRoute(playerPanelReducer(state, { type: 'BACK' }))).toBe(menu);
    expect(events).toEqual([]);
    selectPlayerMenuItem(submenu, 0, push, close);
    expect(events).toEqual(['closed', 'track:audio:8']);
    expect(isPlayerPanelOpen(state)).toBe(false);
  });

  it('ignores disabled rows and selections outside an active menu', () => {
    const handler = vi.fn();
    const menu: PlayerPanelRoute = {
      key: 'menu',
      title: 'Subtitles',
      actions: [{ title: 'Failed', id: 'track:subtitle:2', attributes: { disabled: true } }],
      onSelect: handler,
    };
    selectPlayerMenuItem(menu, 0, handler, handler);
    selectPlayerMenuItem(menu, 1, handler, handler);
    selectPlayerMenuItem({ key: 'episodes' }, 0, handler, handler);
    expect(handler).not.toHaveBeenCalled();
  });
});
