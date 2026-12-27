import { useAppTheme } from '@/lib/theme';
import React, { useEffect } from 'react';
import { Linking, Text, TextInput } from 'react-native';

import { useDesktop } from './runtime';

export const useLocalSearchParams = () => useDesktop().route.params ?? {};
export const useFocusEffect = (effect) => useEffect(effect, [effect]);
export const useRouter = () => useDesktop().router;
export const openBrowserAsync = (url) => Linking.openURL(url);

function Title({ children, style }) {
  const theme = useAppTheme();
  const { canGoBack } = useDesktop();
  return (
    <Text
      accessibilityRole="header"
      numberOfLines={1}
      style={[
        theme.typography.title3,
        { marginHorizontal: theme.spacing.page, marginVertical: theme.spacing.sm },
        style,
        canGoBack && { marginLeft: 62, minHeight: 26, textAlignVertical: 'center' },
      ]}
    >
      {children}
    </Text>
  );
}
function SearchBar({ placeholder, onChangeText, textColor, hintTextColor, ref }) {
  const theme = useAppTheme();
  return (
    <TextInput
      ref={ref}
      autoFocus
      placeholder={placeholder}
      accessibilityLabel={placeholder}
      onChange={onChangeText}
      placeholderTextColor={hintTextColor}
      style={[
        theme.typography.body,
        {
          color: textColor,
          marginHorizontal: theme.spacing.page,
          marginVertical: theme.spacing.sm,
          paddingHorizontal: theme.spacing.md,
          minHeight: theme.sizes.controlMd,
          borderRadius: theme.radius.md,
          backgroundColor: theme.colors.surfaceMuted,
        },
      ]}
    />
  );
}
function Screen({ options }) {
  const { setBackground } = useDesktop();
  const color = options.contentStyle?.backgroundColor;
  useEffect(() => {
    setBackground(color);
    return () => setBackground(undefined);
  }, [color, setBackground]);
  return null;
}
export const Stack = { Title, SearchBar, Screen };
