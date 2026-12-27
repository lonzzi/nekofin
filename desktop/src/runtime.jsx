import React, { createContext, useContext, useState } from 'react';
import { AppState, Pressable, Text } from 'react-native';

export const Desktop = createContext(null);
export const useDesktop = () => useContext(Desktop);
export const useTracedRouter = () => useDesktop().router;
export const useAppNavigation = () => useDesktop().navigate;
export const useMediaServers = () => useDesktop().media;

// The Windows shell reserves the caption strip on screens without artwork.
const edges = { top: 0, left: 0, bottom: 0, right: 0 };
export const useSafeAreaInsets = () => useDesktop()?.playerInsets ?? edges;
export const useHeaderHeight = () => 0;
// Only the top route is mounted on Windows. A pop remounts the previous query.
export const useIsFocused = () => !useDesktop()?.playing;
export const useScreenTransitionReady = () => true;
export function useRefetchOnScreenFocus(query, policy = 'stale') {
  const state = React.useRef(query);
  state.current = query;
  React.useEffect(() => {
    if (!policy) return;
    const subscription = AppState.addEventListener('change', (status) => {
      const active = state.current;
      if (
        status === 'active' &&
        active.isEnabled &&
        active.fetchStatus === 'idle' &&
        (policy === true || active.isStale)
      )
        active.refetch();
    });
    return () => subscription.remove();
  }, [policy]);
}

let notify;
function show(title, options) {
  notify?.([title, options?.description].filter(Boolean).join(' · '));
}
export const toast = { success: show, error: show, info: show };
export function Notifications({ theme }) {
  const [message, setMessage] = useState('');
  React.useEffect(() => {
    notify = setMessage;
    return () => {
      notify = undefined;
    };
  }, []);
  React.useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 6000);
    return () => clearTimeout(timer);
  }, [message]);
  if (!message) return null;
  return (
    <Pressable
      onPress={() => setMessage('')}
      style={{ padding: theme.spacing.md, backgroundColor: theme.colors.surface }}
    >
      <Text accessibilityRole="alert" style={{ color: theme.colors.text }}>
        {message}
      </Text>
    </Pressable>
  );
}
