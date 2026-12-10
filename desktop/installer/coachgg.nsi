; Installateur CoachGG (application de capture) — fabriqué par scripts/build-desktop.mjs.
; Sans droits administrateur : installé dans %LOCALAPPDATA%\Programs\CoachGG.
Unicode true
!include "MUI2.nsh"

Name "CoachGG"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\CoachGG"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "CoachGG ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "CoachGG"
VIAddVersionKey "FileDescription" "CoachGG - capture de tes parties"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "CoachGG"

!define MUI_ICON "${STAGE}\coachgg.ico"
!define MUI_UNICON "${STAGE}\coachgg.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Bienvenue dans CoachGG"
!define MUI_WELCOMEPAGE_TEXT "CoachGG enregistre tes parties de League of Legends tout seul, puis t'explique tes erreurs sur le site.$\r$\n$\r$\nSeule la fenêtre du jeu est filmée : pas de son, pas de micro, pas de webcam.$\r$\n$\r$\nClique sur Installer."
!define MUI_FINISHPAGE_RUN "$INSTDIR\CoachGG.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Ouvrir CoachGG maintenant"
!define MUI_FINISHPAGE_TITLE "C'est installé !"
!define MUI_FINISHPAGE_TEXT "Ouvre CoachGG et connecte ton compte en un clic. Ensuite, joue : tes parties sont enregistrées toutes seules."

!define MUI_PAGE_CUSTOMFUNCTION_SHOW WelcomeShow
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "French"

Function WelcomeShow
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${WM_SETTEXT} 0 "STR:Installer"
FunctionEnd

!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\CoachGG"

Section "CoachGG"
  ; Mise à jour : ferme l'ancienne version (la vidéo en cours reste lisible et sera envoyée au redémarrage).
  nsExec::Exec 'taskkill /IM CoachGG.exe /F'
  Sleep 800
  SetOutPath "$INSTDIR"
  File "${STAGE}\CoachGG.exe"
  File "${STAGE}\ffmpeg.exe"
  File "${STAGE}\coachgg.ico"
  File "${STAGE}\FFMPEG-LICENSE.txt"
  File "${STAGE}\LISEZMOI.txt"
  SetOutPath "$INSTDIR\overlay"
  File "${STAGE}\overlay\main.cjs"
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Desinstaller.exe"
  CreateShortcut "$SMPROGRAMS\CoachGG.lnk" "$INSTDIR\CoachGG.exe" "" "$INSTDIR\coachgg.ico"
  CreateShortcut "$DESKTOP\CoachGG.lnk" "$INSTDIR\CoachGG.exe" "" "$INSTDIR\coachgg.ico"
  ; Lancement avec Windows (désactivable dans l'appli) : CoachGG attend les parties dans la zone de notification.
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "CoachGG" '"$INSTDIR\CoachGG.exe" --hidden'
  WriteRegStr HKCU "${UNINST}" "DisplayName" "CoachGG"
  WriteRegStr HKCU "${UNINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST}" "Publisher" "CoachGG"
  WriteRegStr HKCU "${UNINST}" "DisplayIcon" "$INSTDIR\coachgg.ico"
  WriteRegStr HKCU "${UNINST}" "UninstallString" '"$INSTDIR\Desinstaller.exe"'
  WriteRegDWORD HKCU "${UNINST}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /IM CoachGG.exe /F'
  Sleep 800
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "CoachGG"
  DeleteRegKey HKCU "${UNINST}"
  Delete "$SMPROGRAMS\CoachGG.lnk"
  Delete "$DESKTOP\CoachGG.lnk"
  RMDir /r "$INSTDIR"
  ; Les vidéos pas encore envoyées et la configuration restent dans %APPDATA%\CoachGG.
SectionEnd
