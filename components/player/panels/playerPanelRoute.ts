import type { MenuAction } from '@/components/ui/MenuView';

type PlayerMenuRoute = {
  key: 'menu';
  title: string;
  actions: MenuAction[];
  onSelect: (id: string) => void;
};

export type PlayerPanelRoute =
  | { key: 'episodes' }
  | { key: 'danmaku' }
  | { key: 'danmakuSearch' }
  | PlayerMenuRoute;

export type PlayerPanelState = {
  stack: readonly PlayerPanelRoute[];
};

export type PlayerPanelAction =
  | { type: 'OPEN'; route: PlayerPanelRoute }
  | { type: 'PUSH'; route: PlayerPanelRoute }
  | { type: 'BACK' }
  | { type: 'CLOSE' };

export const INITIAL_PLAYER_PANEL_STATE: PlayerPanelState = { stack: [] };

export function playerPanelReducer(
  state: PlayerPanelState,
  action: PlayerPanelAction,
): PlayerPanelState {
  switch (action.type) {
    case 'OPEN':
      return { stack: [action.route] };
    case 'PUSH':
      return { stack: [...state.stack, action.route] };
    case 'BACK':
      return state.stack.length > 1
        ? { stack: state.stack.slice(0, -1) }
        : INITIAL_PLAYER_PANEL_STATE;
    case 'CLOSE':
      return INITIAL_PLAYER_PANEL_STATE;
  }
}

export function getActivePlayerPanelRoute(state: PlayerPanelState): PlayerPanelRoute | undefined {
  return state.stack.at(-1);
}

export function isPlayerPanelOpen(state: PlayerPanelState): boolean {
  return state.stack.length > 0;
}

// Only the row index crosses the native bridge. Submenus retain the same action
// handler and a leaf closes the whole stack before it can open another panel.
export function selectPlayerMenuItem(
  panel: PlayerPanelRoute | undefined,
  index: number,
  push: (route: PlayerPanelRoute) => void,
  close: () => void,
) {
  if (panel?.key !== 'menu') return;
  const action = panel.actions[index];
  if (!action || action.attributes?.disabled) return;
  if (action.subactions?.length) {
    push({ ...panel, title: action.title, actions: action.subactions });
  } else if (action.id) {
    close();
    panel.onSelect(action.id);
  }
}
