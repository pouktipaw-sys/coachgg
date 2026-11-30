@echo off
REM Cree un raccourci "CoachGG" sur le Bureau (avec l'icone du projet) qui lance CoachGG.bat.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$d=[Environment]::GetFolderPath('Desktop'); $s=(New-Object -ComObject WScript.Shell).CreateShortcut(\"$d\CoachGG.lnk\");" ^
  "$s.TargetPath='%~dp0CoachGG.bat'; $s.WorkingDirectory='%~dp0'; $s.Description='Lancer CoachGG';" ^
  "if (Test-Path '%~dp0scripts\coachgg.ico') { $s.IconLocation='%~dp0scripts\coachgg.ico' };" ^
  "$s.Save()"
if errorlevel 1 (
  echo Impossible de creer le raccourci.
) else (
  echo Raccourci "CoachGG" cree sur le Bureau : double-clique dessus pour lancer le projet.
)
pause
