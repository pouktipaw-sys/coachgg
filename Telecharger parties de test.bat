@echo off
REM Telecharge 20 parties completes de League of Legends (YouTube) pour tester l'analyse video de CoachGG.
REM Installe yt-dlp et FFmpeg si besoin (winget), puis range les MP4 dans le dossier "parties-2" a cote de ce fichier.
REM Usage prive (tests) : ces videos appartiennent a leurs createurs, ne les remets pas en ligne.
title CoachGG - telechargement des parties de test
cd /d "%~dp0"

REM Les programmes installes par winget sont lances depuis ce dossier, meme juste apres l'installation.
set "PATH=%LOCALAPPDATA%\Microsoft\WinGet\Links;%PATH%"

where winget >nul 2>nul
if errorlevel 1 (
  echo winget est introuvable. Installe "App Installer" depuis le Microsoft Store, puis relance ce fichier.
  pause
  exit /b 1
)

where yt-dlp >nul 2>nul
if errorlevel 1 (
  echo Installation de yt-dlp...
  winget install -e --id yt-dlp.yt-dlp --accept-source-agreements --accept-package-agreements
)
where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo Installation de FFmpeg...
  winget install -e --id Gyan.FFmpeg --accept-source-agreements --accept-package-agreements
)

where yt-dlp >nul 2>nul
if errorlevel 1 (
  echo yt-dlp est installe mais pas encore visible : ferme cette fenetre et relance ce fichier.
  pause
  exit /b 1
)
where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo FFmpeg est installe mais pas encore visible : ferme cette fenetre et relance ce fichier.
  pause
  exit /b 1
)

REM Mise a jour de yt-dlp (YouTube change souvent, une vieille version echoue).
yt-dlp -U >nul 2>nul

set "LISTE=%~dp0liens-parties.txt"
if exist "%LISTE%" del "%LISTE%"
>>"%LISTE%" echo https://www.youtube.com/watch?v=wBo84KzNES4
>>"%LISTE%" echo https://www.youtube.com/watch?v=GkGesnLRhqE
>>"%LISTE%" echo https://www.youtube.com/watch?v=J9ilKagtdu0
>>"%LISTE%" echo https://www.youtube.com/watch?v=ySLcry-5_2E
>>"%LISTE%" echo https://www.youtube.com/watch?v=skNZvGCug5o
>>"%LISTE%" echo https://www.youtube.com/watch?v=89VHUJT-p2Q
>>"%LISTE%" echo https://www.youtube.com/watch?v=vlD-yBkx-io
>>"%LISTE%" echo https://www.youtube.com/watch?v=i8copAen8VI
>>"%LISTE%" echo https://www.youtube.com/watch?v=6fX8yt1Cyr4
>>"%LISTE%" echo https://www.youtube.com/watch?v=vsxOD4rl64g
>>"%LISTE%" echo https://www.youtube.com/watch?v=-EDWtqSKyHE
>>"%LISTE%" echo https://www.youtube.com/watch?v=qtwqnKroxpU
>>"%LISTE%" echo https://www.youtube.com/watch?v=jAp0u_Y3BzY
>>"%LISTE%" echo https://www.youtube.com/watch?v=x9ERS7vFw7U
>>"%LISTE%" echo https://www.youtube.com/watch?v=yTrlTL7HUFM
>>"%LISTE%" echo https://www.youtube.com/watch?v=CIgoWlzfLqY
>>"%LISTE%" echo https://www.youtube.com/watch?v=4W7urWm58vw
>>"%LISTE%" echo https://www.youtube.com/watch?v=4ULjbnC5RXU
>>"%LISTE%" echo https://www.youtube.com/watch?v=AfPcbOKIzBk
>>"%LISTE%" echo https://www.youtube.com/watch?v=zC8trE4PX-o

if not exist "parties-2" mkdir "parties-2"
echo.
echo Telechargement des 20 parties en 1080p (environ 10 Go, ca peut prendre du temps)...
echo Les parties deja telechargees sont sautees : tu peux relancer ce fichier si ca coupe.
echo.
yt-dlp -a "%LISTE%" --ignore-errors --no-overwrites --download-archive "parties-2\deja-telecharges.txt" -f "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080]/b" --merge-output-format mp4 -o "parties-2\%%(title)s [%%(id)s].%%(ext)s"

echo.
echo Termine. Les videos sont dans : %~dp0parties-2
echo Mets-les dans un dossier Google Drive partage, ou importe-les dans CoachGG (page Videos, puis Importer).
start "" "%~dp0parties-2"
pause
