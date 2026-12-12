; Installeur Windows de CoachGG (NSIS 3, interface moderne, en français).
; Installation pour l'utilisateur courant, sans droits administrateur : %LOCALAPPDATA%\Programs\CoachGG.
; Construit par build.mjs : makensis -DVERSION=x.y.z -DSRC=release\win-unpacked -DOUT=release\CoachGG-Setup.exe installer.nsi
Unicode true
SetCompressor /SOLID lzma
RequestExecutionLevel user

!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!define APP "CoachGG"
!define EXE "CoachGG.exe"
!define AUMID "gg.coach.desktop"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}"

Name "${APP}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\${APP}"
InstallDirRegKey HKCU "Software\${APP}" "InstallDir"
BrandingText "${APP} ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1036 "ProductName" "${APP}"
VIAddVersionKey /LANG=1036 "FileDescription" "Installation de ${APP}"
VIAddVersionKey /LANG=1036 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1036 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1036 "LegalCopyright" "CoachGG"

!include "MUI2.nsh"
!include "LogicLib.nsh"

!define MUI_ICON "build\icon.ico"
!define MUI_UNICON "build\icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Bienvenue dans l'installation de CoachGG"
!define MUI_WELCOMEPAGE_TEXT "CoachGG enregistre tes parties de League of Legends toute seule et envoie la vidéo à ton coach IA après chaque match.$\r$\n$\r$\nTout est inclus (FFmpeg compris) : rien d'autre à installer.$\r$\n$\r$\nAstuce : dans le jeu, choisis l'affichage « Fenêtré sans bordure »."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Lancer CoachGG"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "build\LICENCES.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "French"

; Ferme CoachGG s'il tourne (mise à jour ou désinstallation).
!macro CloseApp
  nsExec::Exec 'taskkill /IM "${EXE}" /T'
  Sleep 1500
  nsExec::Exec 'taskkill /F /IM "${EXE}" /T'
  Sleep 500
!macroend

Section "CoachGG" SecMain
  SectionIn RO
  !insertmacro CloseApp
  SetOutPath "$INSTDIR"
  ; Ancienne version : on remplace tout le dossier du programme (les réglages et vidéos sont ailleurs, dans %APPDATA%\CoachGG).
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  File /r "${SRC}\*.*"
  WriteUninstaller "$INSTDIR\Desinstaller CoachGG.exe"

  ; Raccourcis
  CreateShortcut "$DESKTOP\${APP}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
  CreateShortcut "$SMPROGRAMS\${APP}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0

  ; Liens coachgg:// (appairage en un clic depuis le site)
  WriteRegStr HKCU "Software\Classes\coachgg" "" "URL:CoachGG"
  WriteRegStr HKCU "Software\Classes\coachgg" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\coachgg\DefaultIcon" "" "$INSTDIR\${EXE},0"
  WriteRegStr HKCU "Software\Classes\coachgg\shell\open\command" "" '"$INSTDIR\${EXE}" "%1"'

  ; « Applications installées » de Windows
  WriteRegStr HKCU "Software\${APP}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "CoachGG"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\${EXE},0"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Desinstaller CoachGG.exe"'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  !insertmacro CloseApp
  Delete "$DESKTOP\${APP}.lnk"
  Delete "$SMPROGRAMS\${APP}.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Classes\coachgg"
  DeleteRegKey HKCU "${UNINST_KEY}"
  DeleteRegKey HKCU "Software\${APP}"
  ; Démarrage avec Windows (entrée écrite par l'application)
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${AUMID}"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP}"
  ; Tes réglages et vidéos restent dans %APPDATA%\CoachGG : on demande avant de les effacer.
  MessageBox MB_YESNO|MB_ICONQUESTION "Supprimer aussi tes réglages et les vidéos encore sur ce PC ($APPDATA\CoachGG) ?" /SD IDNO IDNO keep
    RMDir /r "$APPDATA\CoachGG"
  keep:
SectionEnd
