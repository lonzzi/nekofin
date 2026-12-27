[Setup]
AppId=dev.nekofin.desktop
AppName=NekoFin
AppVersion={#AppVersion}
DefaultDirName={localappdata}\Programs\NekoFin
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\Nekofin.exe
OutputBaseFilename=NekoFin-{#AppVersion}-Windows-x64-Setup
DisableProgramGroupPage=yes
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Files]
Source: "{#Payload}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs

[Icons]
Name: "{autoprograms}\NekoFin"; Filename: "{app}\Nekofin.exe"; WorkingDir: "{app}"
