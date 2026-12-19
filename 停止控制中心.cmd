@echo off
chcp 65001 >nul
title Web of Star Controller · 停止后台
node "%~dp0scripts\background.mjs" stop
echo.
pause
