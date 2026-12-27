const { execFileSync, spawn, spawnSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const path = require('node:path');

const installer = path.join(
  process.env['ProgramFiles(x86)'],
  'Microsoft Visual Studio',
  'Installer',
);
const msbuild = execFileSync(
  path.join(installer, 'vswhere.exe'),
  [
    '-latest',
    '-products',
    '*',
    '-requires',
    'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
    '-find',
    'MSBuild\\Current\\Bin\\amd64\\MSBuild.exe',
  ],
  { encoding: 'utf8' },
).trim();
if (!msbuild) throw new Error('Install Visual Studio with MSVC v143 and a Windows 11 SDK.');

const windows = path.join(__dirname, 'windows');
// MSBuild checks the generated bindings byte for byte, including line endings.
// Regenerate them with the CLI pinned in this checkout before the check runs.
const solution = 'windows\\Nekofin.sln';
execFileSync(
  process.execPath,
  [
    path.join(__dirname, 'node_modules', 'react-native', 'cli.js'),
    'autolink-windows',
    '--no-telemetry',
    '--sln',
    solution,
    '--proj',
    'windows\\Nekofin\\Nekofin.vcxproj',
  ],
  { cwd: __dirname, stdio: 'inherit' },
);
require('./mpv.cjs')();
const result = spawnSync(
  msbuild,
  [
    solution,
    '/restore',
    '/m:4',
    '/nologo',
    '/verbosity:minimal',
    '/p:Configuration=Release',
    '/p:Platform=x64',
  ],
  {
    cwd: __dirname,
    stdio: 'inherit',
    env: { ...process.env, NUGET_PACKAGES: path.join(windows, '.packages') },
  },
);
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
const output = path.join(windows, 'x64', 'Release');
const application = path.join(output, 'Nekofin.exe');
if (!existsSync(application) || !existsSync(path.join(output, 'Bundle', 'index.windows.bundle'))) {
  throw new Error('Incomplete Windows build');
}
console.log(application);
if (process.argv.includes('--run')) {
  spawn(application, [], { cwd: output, detached: true, stdio: 'ignore' }).unref();
}
