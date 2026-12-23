@echo off
rem Lance Morjex, la console de gestion de CoachGG (reglages : morjex\.env).
cd /d "%~dp0"
if not exist "morjex\.env" (
  copy "morjex\.env.example" "morjex\.env" >nul
  echo Remplis d'abord morjex\.env ^(cle MORJEX_API_KEY et mot de passe MORJEX_PASSWORD^), puis relance.
  notepad "morjex\.env"
  pause
  exit /b
)
start "" http://localhost:4100
node morjex\server.mjs
pause
