# Requires a Release build, MSVC v143 redistributables and Inno Setup 6.
param(
    [Parameter(Mandatory)]
    [ValidatePattern('^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$')]
    [string]$Version,
    [string]$Output = "$PSScriptRoot\..\dist",
    [switch]$Verify,
    [switch]$VerifyInput
)
$ErrorActionPreference = 'Stop'

if ($VerifyInput) {
    $Verify = $true
    . "$PSScriptRoot/tests/player-input.ps1"
}

function Test-Playback([string]$Directory, [string]$WorkingDirectory) {
    $start = [Diagnostics.ProcessStartInfo]::new("$Directory\Nekofin.exe", '--verify-package')
    $start.WorkingDirectory = $WorkingDirectory
    $start.UseShellExecute = $false
    $start.RedirectStandardOutput = $true
    $app = [Diagnostics.Process]::Start($start)
    try {
        $deadline = [DateTime]::UtcNow.AddSeconds(45)
        $played = $closed = $keysSent = $false
        $commands = @()
        do {
            $line = $app.StandardOutput.ReadLineAsync()
            $remaining = $deadline - [DateTime]::UtcNow
            if ($remaining.Ticks -le 0 -or !$line.Wait($remaining)) { throw 'Playback timed out' }
            $message = $line.Result
            if ($null -eq $message) { throw 'App exited before playback verification' }
            Write-Host $message
            if ($VerifyInput) {
                if (!$keysSent -and $message -match '^Player sample (\d+) ms' -and [int]$Matches[1] -ge 350) {
                    $keysSent = $true
                    Test-PlayerKeys -ProcessId $app.Id
                }
                if ($message -match '^Player control (pause|play|fullscreen)$') { $commands += $Matches[1] }
            }
            switch ($message) {
                'Test failed' { throw 'Playback failed' }
                'Playback verified' { $played = $true }
                'Embedded player closed' { $closed = $true }
            }
        } until ($played -and $closed)
        if ($VerifyInput) {
            if (($commands -join ',') -ne 'pause,fullscreen,fullscreen,play') {
                throw "Unexpected player commands: $commands"
            }
            Write-Host 'Verified keyboard pause, fullscreen, exit fullscreen and resume.'
        }
        $app.Refresh()
        if (!$app.MainWindowHandle -or !$app.Responding) { throw 'Main window did not respond after playback' }
    } finally {
        if (!$app.HasExited) {
            $null = $app.CloseMainWindow()
            if (!$app.WaitForExit(5000)) { $app.Kill(); $app.WaitForExit() }
        }
        $app.Dispose()
    }
}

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
    $payload = (New-Item -ItemType Directory -Path $payload).FullName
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
            # Get-ChildItem expands the 8.3 username in TEMP. Compute paths
            # relative to the resolved payload rather than slicing a string.
            $packages = @($installed, "$stage\Extracted\NekoFin")
            $root = (Get-Item -LiteralPath $payload).FullName
            foreach ($file in Get-ChildItem -LiteralPath $root -Recurse -File) {
                $name = [IO.Path]::GetRelativePath($root, $file.FullName)
                $hash = (Get-FileHash -LiteralPath $file.FullName).Hash
                foreach ($dir in $packages) {
                    if ((Get-FileHash -LiteralPath (Join-Path $dir $name)).Hash -ne $hash) { throw "Invalid package file $name" }
                }
            }
            # A short, silent YUV clip exercises the installed bundle and the
            # independent D3D11 player without a server, account or codec tools.
            $clip = [IO.File]::Create("$stage\NekoFin-test.y4m")
            try {
                $header = [Text.Encoding]::ASCII.GetBytes("YUV4MPEG2 W320 H180 F24:1 Ip A1:1 C420jpeg`n")
                $marker = [Text.Encoding]::ASCII.GetBytes("FRAME`n")
                $clip.Write($header, 0, $header.Length)
                $frame = [byte[]]::new(320 * 180 * 3 / 2)
                [Array]::Fill[byte]($frame, 128)
                for ($i = 0; $i -lt 144; $i++) {
                    $clip.Write($marker, 0, $marker.Length)
                    [Array]::Fill[byte]($frame, (50 + $i), 0, (320 * 180))
                    $clip.Write($frame, 0, $frame.Length)
                }
            } finally { $clip.Dispose() }
            Write-Host 'Setup and Portable payloads verified. Starting playback.'
            foreach ($dir in $packages) {
                Write-Host "Verifying $dir"
                Test-Playback -Directory $dir -WorkingDirectory $stage.FullName
            }
        } finally {
            $uninstall = Start-Process "$installed\unins000.exe" $silent -Wait -PassThru
            if ($uninstall.ExitCode -or (Test-Path "$installed\Nekofin.exe")) { throw 'Uninstall failed' }
        }
    }
} catch {
    Write-Host $_.ScriptStackTrace
    throw
} finally {
    Remove-Item $stage.FullName -Recurse -Force
}
