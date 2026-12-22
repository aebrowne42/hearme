@echo off
title Blog builder
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   The blog builder needs Node.js, which is free. Get it from https://nodejs.org
  echo   Install it, then open this file again.
  echo.
  pause
  exit /b 1
)
node server.js --open
if errorlevel 1 pause
