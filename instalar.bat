@echo off
chcp 65001 >nul
title VigiaSLP - Instalador Automatico
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup\instalar.ps1" %*
echo.
pause
