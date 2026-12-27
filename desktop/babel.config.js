/* global __dirname */
const { readFileSync, existsSync } = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');

// The desktop bundle is built by Metro without Expo's env transform. Only inline
// the public API prefix, never authentication details or unrelated .env keys.
const envPath = path.resolve(__dirname, '../.env.local');
const local = existsSync(envPath) ? parseEnv(readFileSync(envPath, 'utf8')) : {};
const api =
  process.env.EXPO_PUBLIC_DANDANPLAY_API_URL ?? local.EXPO_PUBLIC_DANDANPLAY_API_URL ?? '';
module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    ({ types: t }) => ({
      visitor: {
        MemberExpression(path) {
          if (path.matchesPattern('process.env.EXPO_PUBLIC_DANDANPLAY_API_URL')) {
            path.replaceWith(t.stringLiteral(api));
          }
        },
      },
    }),
  ],
};
