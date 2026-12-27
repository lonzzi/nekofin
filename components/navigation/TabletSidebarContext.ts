import { createContext, useContext } from 'react';

export const TabletSidebarContext = createContext<{
  isCollapsed: boolean;
  toggleSidebar: () => void;
  showSidebar: () => void;
} | null>(null);

export function useTabletSidebar() {
  return useContext(TabletSidebarContext);
}
