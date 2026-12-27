import type { MediaServerInfo } from '@/services/media/types';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OpenPlayerWindowContext, useOpenPlayer, type PlayerWindowRequest } from './useOpenPlayer';

const mocks = vi.hoisted(() => ({
  currentServer: { id: 'library' } as MediaServerInfo | null,
  setCurrentServer: vi.fn(),
  push: vi.fn(),
}));
vi.mock('@/hooks/performance/useTracedRouter', () => ({ useTracedRouter: () => mocks }));
vi.mock('@/lib/contexts/MediaServerContext', () => ({ useMediaServers: () => mocks }));

function renderButton(openWindow: ((request: PlayerWindowRequest) => void) | null) {
  let play!: ReturnType<typeof useOpenPlayer>;
  function Button() {
    play = useOpenPlayer('test');
    return null;
  }
  renderToStaticMarkup(
    createElement(OpenPlayerWindowContext, { value: openWindow }, createElement(Button)),
  );
  return play;
}

const other = { id: 'other' } as MediaServerInfo;
const params = {
  itemId: 'film',
  mediaSourceId: 'source',
  audioStreamIndex: '2',
  subtitleStreamIndex: '5',
  quality: 'original',
};

describe('shared playback entry point', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  it('opens the selected server and tracks in another window without navigating the library', () => {
    const open = vi.fn();
    const play = renderButton(open);
    play(params, other);
    expect(open).toHaveBeenCalledWith({ params, server: other });
    play({ itemId: 'episode' });
    expect(open).toHaveBeenLastCalledWith({
      params: { itemId: 'episode' },
      server: mocks.currentServer,
    });
    expect(mocks.setCurrentServer).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it('never replaces the library with a player route when the server is missing on Mac', () => {
    const open = vi.fn();
    renderButton(open)(params, null);
    expect(open).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it('uses the existing mobile route and switches server for cross-server playback', () => {
    const play = renderButton(null);
    play(params);
    expect(mocks.setCurrentServer).not.toHaveBeenCalled();
    play(params, other);
    expect(mocks.setCurrentServer).toHaveBeenCalledWith(other);
    expect(mocks.push).toHaveBeenLastCalledWith({ pathname: '/player', params });
  });
});
