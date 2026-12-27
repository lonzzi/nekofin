import 'react-native-url-polyfill/auto';

import { PlayerWindowSurface } from '@/components/player/PlayerWindowSurface';
import { AppRegistry } from 'react-native';

import { name } from './app.json';
import App from './src/App';

AppRegistry.registerComponent(name, () => App);
AppRegistry.registerComponent('NekoFinPlayer', () => PlayerWindowSurface);
