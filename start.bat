@echo off
rem Starts IndustryFour locally: Docker, database, server and web UI. Details in start.ps1.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" %*
if errorlevel 1 pause
