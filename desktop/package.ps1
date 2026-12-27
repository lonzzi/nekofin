# Requires a Release build, MSVC v143 redistributables and Inno Setup 6.
param(
    [Parameter(Mandatory)]
    [ValidatePattern('^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$')]
    [string]$Version,
    [string]$Output = "$PSScriptRoot\..\dist",
    [switch]$Verify
)
$ErrorActionPreference = 'Stop'
$programs = ${env:ProgramFiles(x86)}
$compiler = "$programs\Inno Setup 6\ISCC.exe"
$vs = & "$programs\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
$crt = Get-ChildItem "$vs\VC\Redist\MSVC\*\x64\Microsoft.VC143.CRT" -Directory | Sort-Object FullName -Descending | Select-Object -First 1
if (!$crt) { throw 'MSVC x64 redistributables not found' }
if (!(Test-Path $compiler)) { throw 'Inno Setup 6 not found' }

$out = (New-Item -ItemType Directory -Force -Path $Output).FullName
$prefix = "$out\NekoFin-$Version-Windows-x64"
$stage = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid()))
try {
    $payload = "$stage\NekoFin"
    $source = "$PSScriptRoot\windows\x64\Release"
    New-Item -ItemType Directory -Path $payload | Out-Null
    Copy-Item "$source\*" $payload -Recurse -Exclude *.pdb,*.ilk,*.exp,*.obj,*.ipdb,*.lib,*.iobj,*.recipe,*.tlog,*.map
    Copy-Item "$crt\*.dll" $payload -Force
    Copy-Item "$PSScriptRoot\..\LICENSE" $payload
    foreach ($file in @(
        'Nekofin.exe', 'Bundle\index.windows.bundle', 'Assets\jellyfin.svg', 'Assets\emby.svg',
        'libmpv-2.dll', 'LICENSE.LGPL', 'Microsoft.ReactNative.dll', 'hermes.dll',
        'Microsoft.UI.Xaml.dll', 'vcruntime140.dll', 'msvcp140.dll'
    )) {
        if (!(Get-Item "$payload\$file").Length) { throw "Missing application file $file" }
    }

    # Both packages use exactly the same self-contained application directory.
    $zip = "$prefix-Portable.zip"
    if (Test-Path $zip) { Remove-Item $zip }
    [IO.Compression.ZipFile]::CreateFromDirectory($payload, $zip, 'Optimal', $true)
    & $compiler /Qp "/DAppVersion=$Version" "/DPayload=$payload" "/O$out" "$PSScriptRoot\installer.iss"
    if ($LASTEXITCODE) { throw "Inno Setup failed ($LASTEXITCODE)" }

    if ($Verify) {
        $installed = "$stage\Installed"
        $silent = '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART'
        [IO.Compression.ZipFile]::ExtractToDirectory($zip, "$stage\Extracted")
        $setup = Start-Process "$prefix-Setup.exe" "$silent /DIR=""$installed""" -Wait -PassThru
        if ($setup.ExitCode) { throw "Setup failed ($($setup.ExitCode))" }
        try {
            foreach ($file in Get-ChildItem $payload -Recurse -File) {
                $name = $file.FullName.Substring($payload.Length)
                $hash = (Get-FileHash $file.FullName).Hash
                foreach ($dir in @($installed, "$stage\Extracted\NekoFin")) {
                    if ((Get-FileHash "$dir$name").Hash -ne $hash) { throw "Invalid package file $name" }
                }
            }
            $app = Start-Process "$installed\Nekofin.exe" -WorkingDirectory $installed -PassThru
            try {
                if ($app.WaitForExit(10000)) { throw "App exited during startup ($($app.ExitCode))" }
                $app.Refresh()
                if (!$app.MainWindowHandle -or !$app.Responding) { throw 'App window did not respond' }
            } finally {
                if (!$app.HasExited) {
                    $null = $app.CloseMainWindow()
                    if (!$app.WaitForExit(5000)) { $app.Kill(); $app.WaitForExit() }
                }
            }
        } finally {
            $uninstall = Start-Process "$installed\unins000.exe" $silent -Wait -PassThru
            if ($uninstall.ExitCode -or (Test-Path "$installed\Nekofin.exe")) { throw 'Uninstall failed' }
        }
    }
} finally {
    Remove-Item $stage.FullName -Recurse -Force
}
