@echo off
chcp 65001 >nul
title VigiaSLP - Apagado Seguro
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup\detener.ps1" %*
echo.
pause
