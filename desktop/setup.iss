#define ProductName "Esfera Studio"
#define Executable "Esfera Studio.exe"

[Setup]
AppId=EsferaStudio.Desktop
AppName={#ProductName}
AppVersion={#StudioVersion}
AppVerName={#ProductName} {#StudioVersion}
VersionInfoVersion={#StudioVersion}.0
DefaultDirName={localappdata}\Programs\Esfera Studio
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
UsePreviousAppDir=yes
DisableProgramGroupPage=yes
WizardStyle=modern
SetupIconFile={#StudioIcon}
UninstallDisplayIcon={app}\{#Executable}
OutputBaseFilename=installer
Compression=lzma2
SolidCompression=yes
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
Name: "desktopicon"; Description: "Crear un acceso directo en el escritorio"; Flags: unchecked

[Files]
Source: "{#Bundle}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\{#ProductName}"; Filename: "{app}\{#Executable}"
Name: "{userdesktop}\{#ProductName}"; Filename: "{app}\{#Executable}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#Executable}"; Description: "Abrir Esfera Studio"; Flags: nowait postinstall skipifsilent
