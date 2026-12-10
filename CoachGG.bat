@echo off
REM Double-clique ce fichier pour lancer CoachGG (mise a jour, installation, base de donnees, serveur, navigateur).
REM Apres le premier lancement, CoachGG demarre tout seul avec Windows : il suffit d'ouvrir http://localhost:3000
title CoachGG
cd /d "%~dp0"
if /i "%~1"=="--boot" set COACHGG_NO_BROWSER=1
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js n'est pas installe : telecharge-le sur https://nodejs.org puis relance.
  pause
  exit /b 1
)
node scripts\start.mjs
if errorlevel 1 if /i not "%~1"=="--boot" pause
