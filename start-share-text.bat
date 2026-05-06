@echo off
setlocal

set "ROOT_DIR=%~dp0"
cd /d "%ROOT_DIR%"

for /f "usebackq delims=" %%I in (`powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ips = Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' } | Select-Object -ExpandProperty IPAddress -Unique; " ^
  "$ips -join ','"`) do set "LAN_IPS=%%I"

for /f "tokens=1 delims=," %%I in ("%LAN_IPS%") do set "PRIMARY_LAN_IP=%%I"

if not defined PRIMARY_LAN_IP set "PRIMARY_LAN_IP=localhost"
set "NEXT_ALLOWED_DEV_ORIGINS=%LAN_IPS%"
set "JWT_SECRET=share-text-dev-secret-with-at-least-32-bytes"

echo Starting Share Text development servers...
echo.
echo Local frontend:   http://localhost:3000
echo Shared frontend:  http://%PRIMARY_LAN_IP%:3000
echo Backend API:      http://%PRIMARY_LAN_IP%:8000
echo Allowed dev IPs:  %NEXT_ALLOWED_DEV_ORIGINS%
echo.

start "Share Text Frontend" powershell -NoExit -Command "$env:NEXT_ALLOWED_DEV_ORIGINS='%NEXT_ALLOWED_DEV_ORIGINS%'; Set-Location -LiteralPath '%ROOT_DIR%'; npm run dev"
start "Share Text Backend" powershell -NoExit -Command "$env:JWT_SECRET='%JWT_SECRET%'; Set-Location -LiteralPath '%ROOT_DIR%'; npm run dev:backend"

echo Frontend and backend are launching in separate windows.
