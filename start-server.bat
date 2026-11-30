@echo off
rem Sorazu server launcher (for Task Scheduler / startup)
cd /d "%~dp0"
set PYTHONIOENCODING=utf-8
rem Change HOST to 0.0.0.0 to allow access from other devices on the LAN
if "%HOST%"=="" set HOST=127.0.0.1
if "%PORT%"=="" set PORT=8000
:loop
python server.py >> server.log 2>&1
echo [%date% %time%] server stopped, restarting in 5 seconds >> server.log
timeout /t 5 /nobreak > nul
goto loop
