; Installeur Windows de l'agent PC CoachGG (Inno Setup 6).
; Construit par .github/workflows/desktop.yml : iscc /DAppVersion=0.1.0 desktop\installer\coachgg.iss
; Contenu attendu dans dist-desktop\ : « CoachGG Agent.exe » (scripts/build-desktop.mjs), ffmpeg.exe (build LGPL),
; overlay\main.cjs, licenses\ (notice FFmpeg + sources). Installation par utilisateur, sans droits administrateur.

#ifndef AppVersion
  #define AppVersion "0.1.0"
#endif

[Setup]
AppId={{9BD0E0B5-755D-4A9A-9F5D-4FFAAD9800DA}
AppName=CoachGG Agent
AppVersion={#AppVersion}
AppPublisher=CoachGG
DefaultDirName={localappdata}\Programs\CoachGG Agent
DefaultGroupName=CoachGG
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\..\dist-desktop
OutputBaseFilename=CoachGG-Agent-Setup-{#AppVersion}
SetupIconFile=..\..\scripts\coachgg.ico
UninstallDisplayIcon={app}\CoachGG Agent.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=yes

[Languages]
Name: "fr"; MessagesFile: "compiler:Languages\French.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "autostart"; Description: "Démarrer l'agent avec Windows (réduit, attend tes parties)"; Flags: checkedonce

[Files]
Source: "..\..\dist-desktop\CoachGG Agent.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\dist-desktop\ffmpeg.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\dist-desktop\overlay\*"; DestDir: "{app}\overlay"; Flags: ignoreversion recursesubdirs
Source: "..\..\dist-desktop\licenses\*"; DestDir: "{app}\licenses"; Flags: ignoreversion recursesubdirs
Source: "..\..\dist-desktop\agent.cjs.LEGAL.txt"; DestDir: "{app}\licenses"; Flags: ignoreversion skipifsourcedoesntexist

[Icons]
Name: "{group}\CoachGG Agent"; Filename: "{app}\CoachGG Agent.exe"; Parameters: "start"; WorkingDir: "{app}"
Name: "{group}\Désinstaller CoachGG Agent"; Filename: "{uninstallexe}"
Name: "{userstartup}\CoachGG Agent"; Filename: "{app}\CoachGG Agent.exe"; Parameters: "start"; WorkingDir: "{app}"; Flags: runminimized; Tasks: autostart

[Run]
Filename: "{app}\CoachGG Agent.exe"; Parameters: "start"; WorkingDir: "{app}"; Description: "Lancer CoachGG Agent"; Flags: postinstall nowait skipifsilent runminimized

[UninstallRun]
Filename: "{cmd}"; Parameters: "/c taskkill /im ""CoachGG Agent.exe"" /f"; Flags: runhidden; RunOnceId: "StopAgent"

[UninstallDelete]
; Raccourci créé par « coachgg-agent autostart on » (en plus de celui de l'installeur).
Type: files; Name: "{userstartup}\CoachGG Agent.cmd"
; Les vidéos et la configuration (%APPDATA%\CoachGG) sont conservées : l'utilisateur les supprime lui-même.
