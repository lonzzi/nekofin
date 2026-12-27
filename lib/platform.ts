import { Platform } from 'react-native';

// Catalyst runs the iOS bundle, including the iPad interface idiom.
export const isMacCatalyst = Platform.OS === 'ios' && Platform.isMacCatalyst === true;

export const isWindows = Platform.OS === 'windows';
export const isDesktop = isMacCatalyst || isWindows;
