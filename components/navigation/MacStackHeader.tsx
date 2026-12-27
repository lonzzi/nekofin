import { useTranslation } from '@/lib/i18n';
import { isMacCatalyst } from '@/lib/platform';
import { requireNativeView } from 'expo';
import type { NativeStackHeaderProps } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import { isValidElement, useRef, type ComponentProps } from 'react';
import type { NativeSyntheticEvent, TextInputFocusEventData, ViewProps } from 'react-native';

import { HeaderActionProgress } from './HeaderActionProgress';
import { macToolbarItems, type ToolbarEntry } from './macToolbarItems';

const Toolbar = isMacCatalyst
  ? requireNativeView<
      ViewProps & {
        pageTitle: string;
        leading: ToolbarEntry[];
        trailing: ToolbarEntry[];
        onSelectAction: (event: NativeSyntheticEvent<{ index: number }>) => void;
        progressLabel?: string;
        searchPlaceholder?: string;
        searchText?: string;
        onSearchText?: (event: NativeSyntheticEvent<TextInputFocusEventData>) => void;
      }
    >('NativeLayout', 'LibraryToolbarView')
  : null;

// Project the stack's native buttons into the existing Mac title bar. A stack can
// keep other screens mounted, but only the focused screen owns the window chrome.
export function MacStackHeader({ options, navigation, back }: NativeStackHeaderProps) {
  const focused = useIsFocused();
  const { t } = useTranslation();
  const searchText = useRef('');
  if (!Toolbar || !focused) return null;
  const props = { canGoBack: !!back, tintColor: options.headerTintColor };
  const left = [...(options.unstable_headerLeftItems?.(props) ?? [])];
  const right = options.unstable_headerRightItems?.(props) ?? [];
  if (back && options.headerBackVisible !== false) {
    left.unshift({
      type: 'button',
      label: t('common.back'),
      icon: { type: 'sfSymbol', name: 'chevron.backward' },
      onPress: () => navigation.goBack(),
    });
  }
  const { leading, trailing, actions } = macToolbarItems(left, right);
  const custom = right.find((item) => item.type === 'custom')?.element;
  const progressLabel =
    isValidElement<ComponentProps<typeof HeaderActionProgress>>(custom) &&
    custom.type === HeaderActionProgress
      ? custom.props.label
      : undefined;
  const search = options.headerSearchBarOptions;
  return (
    <Toolbar
      pointerEvents="none"
      pageTitle={
        typeof options.headerTitle === 'string' ? options.headerTitle : (options.title ?? '')
      }
      leading={leading}
      trailing={trailing}
      onSelectAction={({ nativeEvent }) => actions[nativeEvent.index]?.()}
      progressLabel={progressLabel}
      searchPlaceholder={search?.placeholder}
      searchText={search ? searchText.current : undefined}
      onSearchText={(event) => {
        searchText.current = event.nativeEvent.text;
        search?.onChangeText?.(event);
      }}
    />
  );
}
