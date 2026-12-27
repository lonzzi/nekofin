import React from 'react';
import { Image as NativeImage, processColor, TurboModuleRegistry, View } from 'react-native';
import * as NativeComponentRegistry from 'react-native/Libraries/NativeComponent/NativeComponentRegistry';

export const isGlassEffectAPIAvailable = () => false;
export const isLiquidGlassAvailable = () => false;
export const BlurTargetView = View;
export function BlurView({ children, style, pointerEvents, tint }) {
  return (
    <View
      pointerEvents={pointerEvents}
      style={[
        tint === 'systemUltraThinMaterialDark' && { backgroundColor: 'rgba(0,0,0,0.44)' },
        style,
      ]}
    >
      {children}
    </View>
  );
}

let firstRemoteImage = true;
export function Image({
  source,
  style,
  contentFit,
  contentPosition,
  blurRadius,
  onLoad,
  onDisplay,
  onError,
}) {
  const [ratio, setRatio] = React.useState(0);
  const leftAligned = contentFit === 'contain' && contentPosition === 'left center';
  const resolved = React.useMemo(() => {
    if (!source?.uri || !/^https?:/i.test(source.uri)) return source;
    const uri = new URL(source.uri);
    // Prefer WIC codecs present on all desktop installations. Logos need alpha.
    if (/\/Images\//i.test(uri.pathname)) {
      uri.searchParams.delete('Format');
      uri.searchParams.set('format', /\/Logo\b/i.test(uri.pathname) ? 'Png' : 'Jpg');
    }
    return { ...source, uri: uri.toString() };
  }, [source]);
  return (
    <NativeImage
      source={resolved}
      blurRadius={blurRadius}
      style={[
        style,
        leftAligned &&
          ratio > 0 && { right: undefined, height: '100%', aspectRatio: ratio, maxWidth: '100%' },
      ]}
      resizeMode={contentFit === 'contain' ? 'contain' : 'cover'}
      onError={onError}
      onLoad={(e) => {
        const size = e.nativeEvent?.source;
        if (leftAligned) {
          if (size?.width > 0 && size?.height > 0) setRatio(size.width / size.height);
          // RNW can return the request dimensions (0 x 0) in its load event.
          else if (resolved?.uri)
            NativeImage.getSize(
              resolved.uri,
              (w, h) => {
                if (w > 0 && h > 0) setRatio(w / h);
              },
              () => {},
            );
        }
        if (firstRemoteImage && source?.uri?.startsWith('http')) {
          firstRemoteImage = false;
          TurboModuleRegistry.get('NekofinTestServer')?.report(6);
        }
        onLoad?.(e);
        onDisplay?.();
      }}
    />
  );
}

// Match the shared Expo gradient stops in the Windows compositor. The
// header uses the same alpha mask as iPad, including its eased transition.
function registerGradient(uiViewClassName) {
  return NativeComponentRegistry.get(uiViewClassName, () => ({
    uiViewClassName,
    validAttributes: { ramp: true },
  }));
}
const Gradient = registerGradient('NekofinGradient');
const HeaderMask = registerGradient('NekofinHeaderMask');

function useRamp({ colors, locations, start, end }) {
  return React.useMemo(
    () => [
      start?.x ?? 0.5,
      start?.y ?? 0,
      end?.x ?? 0.5,
      end?.y ?? 1,
      ...colors.flatMap((color, i) => [
        locations?.[i] ?? i / (colors.length - 1),
        processColor(color) >>> 0,
      ]),
    ],
    [colors, locations, start, end],
  );
}

export function LinearGradient({ style, children, ...props }) {
  const ramp = useRamp(props);
  return (
    <Gradient pointerEvents="none" ramp={ramp} style={style}>
      {children}
    </Gradient>
  );
}

export default function MaskedView({ style, children, maskElement }) {
  const ramp = useRamp(maskElement.props);
  return (
    <HeaderMask style={style} ramp={ramp}>
      {children}
    </HeaderMask>
  );
}
