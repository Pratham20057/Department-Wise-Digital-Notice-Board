@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Installing the website packages...
  call npm install
  if errorlevel 1 goto failed
)
call npm run dev
if errorlevel 1 goto failed
goto end
:failed
echo.
echo The project could not start. Check that Node.js and Python are installed and close older project server windows.
pause
:end
