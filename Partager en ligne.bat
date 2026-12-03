@echo off
REM Met CoachGG en ligne depuis ce PC : adresse https publique (tunnel Cloudflare gratuit, sans compte).
REM Le site reste accessible tant que cette fenetre est ouverte et le PC allume.
title CoachGG - en ligne
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js n'est pas installe : telecharge-le sur https://nodejs.org puis relance.
  pause
  exit /b 1
)
node scripts\share.mjs
pause
