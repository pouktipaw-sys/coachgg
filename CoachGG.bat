@echo off
REM Double-clique ce fichier pour lancer CoachGG (installation, base de donnees, serveur, navigateur).
title CoachGG
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js n'est pas installe : telecharge-le sur https://nodejs.org puis relance.
  pause
  exit /b 1
)
node scripts\start.mjs
if errorlevel 1 pause
