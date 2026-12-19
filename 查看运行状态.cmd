@echo off
chcp 65001 >nul
title Web of Star Controller · 运行状态
node "%~dp0scripts\background.mjs" status
echo.
pause
