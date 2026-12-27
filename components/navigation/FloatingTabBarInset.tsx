import { usesAndroidNavigationRail } from '@/lib/adaptiveLayout';
import { createContext, useContext } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const FloatingTabBarInsetContext = createContext<number | null>(null);

export const FloatingTabBarInsetProvider = FloatingTabBarInsetContext.Provider;

// Only Android's floating tabs depend on window size. Subscribing the tab root
// on Catalyst would rebuild the entire split view on every resize event.
export const useTabBarLayout =
  Platform.OS === 'android' ? useAndroidTabBarLayout : () => ({ rail: false, bottomInset: 0 });

function useAndroidTabBarLayout() {
  const insets = useSafeAreaInsets();
  const { fontScale, width, height } = useWindowDimensions();
  const rail = usesAndroidNavigationRail(width, height);
  // Match the native capsule height, its 8dp bottom gap and 8dp of content clearance.
  const bottomInset = rail ? insets.bottom : insets.bottom + Math.max(64, 40 + 24 * fontScale) + 16;
  return { rail, bottomInset };
}

export function useFloatingTabBarInset() {
  const inset = useContext(FloatingTabBarInsetContext);
  const insets = useSafeAreaInsets();
  return inset ?? insets.bottom;
}
