@echo off
cd /d "%~dp0"

:: Criar pasta logs se nao existir
if not exist logs mkdir logs

:: ===============================
:: INICIAR BACKEND
:: ===============================
start "" /B cmd /c "cd server && node index.js > ..\logs\backend.log 2>&1"

:: ===============================
:: INICIAR FRONTEND
:: ===============================
start "" /B cmd /c "npm run dev > logs\frontend.log 2>&1"

:: ===============================
:: AGUARDAR ARRANQUE
:: ===============================
timeout /t 6 /nobreak >nul

:: ===============================
:: ABRIR SISTEMA
:: ===============================
start http://localhost:5173

exit