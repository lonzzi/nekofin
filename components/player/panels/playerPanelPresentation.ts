import { useEffect, useRef, type ReactNode } from 'react';

import type { PlayerPanelRoute } from './playerPanelRoute';

type PanelKey = PlayerPanelRoute['key'];

export type PlayerPanelHostProps = {
  visible: boolean;
  title: string;
  page?: PanelKey;
  pages: Record<PanelKey, ReactNode>;
  onDismiss: () => void;
  onBack?: () => void;
  testID?: string;
};

/** Keep the last panel mounted while the native dismissal animation finishes. */
export function usePlayerPanelPresentation({
  visible,
  title,
  page,
  pages,
  onBack,
}: PlayerPanelHostProps) {
  const children = page ? pages[page] : null;
  const last = useRef({ title, page, children, onBack });
  useEffect(() => {
    if (visible) last.current = { title, page, children, onBack };
  }, [visible, title, page, children, onBack]);
  return visible ? { title, page, children, onBack } : last.current;
}
