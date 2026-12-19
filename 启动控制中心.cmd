@echo off
chcp 65001 >nul
title Web of Star Controller
node "%~dp0scripts\background.mjs" start
echo.
pause
