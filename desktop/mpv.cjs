// Official LGPL Windows SDK. Only the pinned x64 archive is accepted.
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const url =
  'https://github.com/mpv-player/mpv/releases/download/v0.42.0/libmpv-v0.42.0-x86_64-w64-mingw32-lgpl.zip';
const checksum = '8e5f77430efc53ef175804ba6618527e3af0448a0dcabf04d3cc72659d1a6fce';
const sdk = path.resolve(__dirname, 'windows/.packages/libmpv-0.42.0');
const zip = sdk + '.zip';
const valid = () =>
  existsSync(zip) && createHash('sha256').update(readFileSync(zip)).digest('hex') === checksum;
module.exports = function restoreMpv() {
  mkdirSync(sdk, { recursive: true });
  if (!valid()) {
    execFileSync(
      'curl.exe',
      ['--fail', '--location', '--retry', '2', '--silent', '--show-error', '--output', zip, url],
      { stdio: 'inherit' },
    );
    if (!valid()) throw new Error('libmpv archive checksum mismatch');
  }
  const ready = path.join(sdk, '.restored');
  if (!existsSync(ready) || readFileSync(ready, 'utf8') !== checksum) {
    execFileSync('tar.exe', ['-xf', zip, '-C', sdk]);
    writeFileSync(ready, checksum);
  }
};
