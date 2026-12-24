@echo off
rem Dids rootdids.github.io local host — double-click launcher for serve.ps1
rem Keeps the terminal open after the server stops so you can read the log.
pushd "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" %*
echo.
echo [server stopped]
pause
popd
