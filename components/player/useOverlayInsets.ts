import { useContentDimensions } from '@/hooks/useContentDimensions';
import { isMacCatalyst } from '@/lib/platform';
import { useMemo } from 'react';
import { Platform } from 'react-native';

import { derivePlayerOverlayLayout } from './playerLayout';

export function useOverlayInsets() {
  const { width, height } = useContentDimensions();

  return useMemo(() => {
    const layout = derivePlayerOverlayLayout(width, height, isMacCatalyst);
    return {
      ...layout,
      side: layout.side + (Platform.OS === 'android' ? 16 : 0),
      safeSideGap: Platform.OS === 'android' ? 24 : 8,
    };
  }, [height, width]);
}
