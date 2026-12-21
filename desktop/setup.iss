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
UsePreviousSetupType=no
UsePreviousTasks=no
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

[Types]
Name: "full"; Description: "Completa (recomendada)"
Name: "custom"; Description: "Personalizada"; Flags: iscustom

[Components]
Name: "editor"; Description: "Editor visual"; Types: full custom; Flags: fixed
Name: "motor"; Description: "Motor de generación Python"; Types: full custom; Flags: fixed
Name: "analog"; Description: "Plantillas analógicas"; Types: full custom; Flags: fixed
Name: "digital"; Description: "Plantillas digitales"; Types: full custom; Flags: fixed
Name: "easyface"; Description: "Compilador EasyFace 4.51 (descarga si falta)"; Types: full
Name: "validador"; Description: "Validador BIN (descarga si falta)"; Types: full

[Tasks]
Name: "desktopicon"; Description: "Crear un acceso directo en el escritorio"

[InstallDelete]
Type: filesandordirs; Name: "{app}\_internal"
Type: filesandordirs; Name: "{app}\Licencias"

[Files]
Source: "{#Bundle}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\{#ProductName}"; Filename: "{app}\{#Executable}"
Name: "{userdesktop}\{#ProductName}"; Filename: "{app}\{#Executable}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#Executable}"; Description: "Abrir Esfera Studio"; Flags: nowait postinstall skipifsilent

[Code]
procedure CurStepChanged(CurStep: TSetupStep);
var
  Tools: String;
  ResultCode: Integer;
begin
  if CurStep <> ssPostInstall then Exit;
  Log('Componentes seleccionados: ' + WizardSelectedComponents(False));
  Log('Tareas seleccionadas: ' + WizardSelectedTasks(False));
  Tools := '';
  if WizardIsComponentSelected('easyface') then Tools := Tools + ' easyface';
  if WizardIsComponentSelected('validador') then Tools := Tools + ' validador';
  if Tools = '' then Exit;
  WizardForm.StatusLabel.Caption := 'Verificando herramientas BIN y descargando las que falten desde GitHub…';
  if not Exec(ExpandConstant('{app}\{#Executable}'), '--componentes' + Tools,
              ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, ResultCode)
     or (ResultCode <> 0) then begin
    Log('Error al instalar las herramientas BIN. Código ' + IntToStr(ResultCode));
    SuppressibleMsgBox('Esfera Studio se instaló. Quedan herramientas BIN pendientes. ' +
      'Puedes editar y exportar PNG y FPRJ. Para reintentar, abre Ajustes de escritorio y pulsa Instalar herramientas.',
      mbInformation, MB_OK, IDOK);
  end else
    Log('Herramientas seleccionadas verificadas.');
end;
