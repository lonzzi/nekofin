type Key = {
  key: string;
  code?: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
};

const shortcuts: Record<string, string> = {
  Space: 'togglePause',
  KeyF: 'fullscreen',
  F11: 'fullscreen',
  KeyM: 'mute',
  Escape: 'escape',
  ArrowLeft: 'back',
  ArrowRight: 'forward',
  ArrowUp: 'louder',
  ArrowDown: 'quieter',
};

function shortcutCode(event: Key) {
  const { key, code } = event;
  if (key === ' ' || key === 'Spacebar' || key === 'Space') return 'Space';
  if (key === 'f' || key === 'F') return 'KeyF';
  if (key === 'm' || key === 'M') return 'KeyM';
  return code || key;
}

// A focused RNW Pressable arms on key-down and activates on key-up.
// Capture both phases so a keyboard gesture never enters the pointer click timer.
export function handlePlayerKey(
  event: { nativeEvent: Key; preventDefault(): void; stopPropagation(): void },
  down: boolean,
  held: Set<string>,
  inPanel: boolean,
) {
  const key = event.nativeEvent;
  const code = shortcutCode(key);
  if (!Object.hasOwn(shortcuts, code)) return;
  const pressed = held.has(code);
  if (!pressed && (key.altKey || key.ctrlKey || key.metaKey || key.shiftKey)) return;
  if (!pressed && inPanel && code !== 'Escape') return;
  event.preventDefault();
  event.stopPropagation();
  if (!down) {
    held.delete(code);
    return;
  }
  if (pressed && (!code.startsWith('Arrow') || inPanel)) return;
  held.add(code);
  return shortcuts[code];
}
