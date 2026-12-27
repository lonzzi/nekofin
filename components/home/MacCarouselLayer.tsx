import {
  DESKTOP_CAROUSEL_HEIGHT_RATIO,
  HOME_CAROUSEL_IMAGE_WIDTHS,
} from '@/components/home/homePerformanceConfig';
import { ItemImage } from '@/components/ItemImage';
import { isMacCatalyst } from '@/lib/platform';
import { requireNativeView } from 'expo';
import { useState, type ComponentProps } from 'react';
import { StyleSheet, type ViewProps } from 'react-native';

type LayerProps = ViewProps &
  (
    | { part: 'artwork'; imageAspect: number; heightRatio: number }
    | { part: 'pagination' }
    | { part: 'body'; headerHeight: number; heightRatio: number }
  );

export const MacCarouselLayer = isMacCatalyst
  ? requireNativeView<LayerProps>('NativeLayout', 'CarouselLayerView')
  : null;

export function MacCarouselBody({
  headerHeight = 0,
  ...props
}: ViewProps & { headerHeight?: number }) {
  return MacCarouselLayer ? (
    <MacCarouselLayer
      {...props}
      part="body"
      headerHeight={headerHeight}
      heightRatio={DESKTOP_CAROUSEL_HEIGHT_RATIO}
    />
  ) : null;
}

// Keep Expo Image's bounds stable so a window resize never restarts its loader.
// The native layer crops the full image to the visible part of the header.
function MacArtwork({ style, onLoad, ...props }: ComponentProps<typeof ItemImage>) {
  const [aspect, setAspect] = useState(16 / 9);
  if (!MacCarouselLayer) return null;
  return (
    <MacCarouselLayer
      part="artwork"
      imageAspect={aspect}
      heightRatio={DESKTOP_CAROUSEL_HEIGHT_RATIO}
      style={styles.frame}
    >
      <ItemImage
        {...props}
        style={[style, styles.canvas]}
        contentFit="contain"
        onLoad={(event) => {
          const { width, height } = event.source;
          if (width > 0 && height > 0) setAspect(width / height);
          onLoad?.(event);
        }}
      />
    </MacCarouselLayer>
  );
}

export const CarouselArtwork = isMacCatalyst ? MacArtwork : ItemImage;

const styles = StyleSheet.create({
  frame: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  canvas: {
    width: HOME_CAROUSEL_IMAGE_WIDTHS.hero,
    height: (HOME_CAROUSEL_IMAGE_WIDTHS.hero * 9) / 16,
    flexShrink: 0,
  },
});
