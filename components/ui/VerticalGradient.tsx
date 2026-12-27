import { isMacCatalyst } from '@/lib/platform';
import { requireNativeView } from 'expo';
import { LinearGradient, type LinearGradientProps } from 'expo-linear-gradient';
import { processColor, type ViewProps } from 'react-native';

type Props = ViewProps & Pick<LinearGradientProps, 'colors' | 'locations'>;

const MacGradient = isMacCatalyst
  ? requireNativeView<
      ViewProps & {
        colors: ReturnType<typeof processColor>[];
        locations?: Props['locations'];
      }
    >('NativeLayout', 'WindowGradientView')
  : null;

// Large fades resize with the window. Let Core Animation scale the gradient
// instead of drawing another full-resolution bitmap on every bounds change.
export function VerticalGradient({ colors, locations, ...props }: Props) {
  return MacGradient ? (
    <MacGradient {...props} colors={colors.map(processColor)} locations={locations} />
  ) : (
    <LinearGradient {...props} colors={colors} locations={locations} />
  );
}
