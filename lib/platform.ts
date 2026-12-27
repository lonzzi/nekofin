import { Platform } from 'react-native';

// Catalyst runs the iOS bundle, including the iPad interface idiom.
export const isMacCatalyst = Platform.OS === 'ios' && Platform.isMacCatalyst === true;
