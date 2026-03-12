@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Meu Super Pro - Instalacao Automatica
cd /d "%~dp0"

color 0B
cls

echo ==============================================================
echo            MEU SUPER PRO - INSTALADOR AUTOMATICO
echo ==============================================================
echo.

set MIN_NODE_MAJOR=18

:: ==============================================================
:: 1 - VERIFICAR NODE
:: ==============================================================

echo [1/7] A verificar Node.js...

where node >nul 2>&1
if errorlevel 1 (
color 0C
echo.
echo ERRO: Node.js nao encontrado.
echo Instale em: https://nodejs.org
echo.
pause
exit
)

for /f "tokens=1 delims=v." %%a in ('node -v') do set NODE_MAJOR=%%a

if !NODE_MAJOR! LSS %MIN_NODE_MAJOR% (
color 0C
echo.
echo ERRO: Node.js precisa ser versao %MIN_NODE_MAJOR% ou superior.
echo Atualize o Node.js.
echo.
pause
exit
)

echo Node OK
echo.

:: ==============================================================
:: 2 - FECHAR PROCESSOS NODE
:: ==============================================================

echo [2/7] A fechar processos Node...

taskkill /f /im node.exe >nul 2>&1
taskkill /f /im npm.exe >nul 2>&1

timeout /t 2 >nul

echo Processos finalizados.
echo.

:: ==============================================================
:: 3 - VERIFICAR DEPENDENCIAS
:: ==============================================================

echo [3/7] A verificar dependencias...

if not exist node_modules (
echo node_modules nao encontrado. Instalacao limpa sera feita.
) else (
echo node_modules encontrado. Dependencias serao atualizadas.
)

echo.

:: ==============================================================
:: 4 - INSTALAR DEPENDENCIAS
:: ==============================================================

echo [4/7] A instalar dependencias...

call npm install --legacy-peer-deps

if errorlevel 1 (
color 0C
echo.
echo ERRO ao instalar dependencias.
pause
exit
)

echo Dependencias instaladas com sucesso.
echo.

:: ==============================================================
:: 5 - CONFIGURAR PORTA DO SERVIDOR
:: ==============================================================

echo [5/7] Configuracao da porta do servidor
echo.

:askPort
set SERVER_PORT=
set /p SERVER_PORT=Escolha a porta do servidor (default 3001):

if "%SERVER_PORT%"=="" set SERVER_PORT=3001

netstat -ano | findstr :%SERVER_PORT% >nul

if not errorlevel 1 (
color 0C
echo.
echo A porta %SERVER_PORT% ja esta em uso.
echo Escolha outra porta.
echo.
color 0B
goto askPort
)

echo Porta %SERVER_PORT% disponivel.
echo.

:: ==============================================================
:: CONFIGURAR PORTA POSTGRESQL
:: ==============================================================

:askDBPort
set DB_PORT=
set /p DB_PORT=Porta do PostgreSQL (default 5432):

if "%DB_PORT%"=="" set DB_PORT=5432

echo Porta PostgreSQL definida: %DB_PORT%
echo.

:: ==============================================================
:: 6 - CRIAR ESTRUTURA
:: ==============================================================

echo [6/7] A verificar estrutura do sistema...

if not exist config mkdir config
if not exist certificados mkdir certificados
if not exist uploads mkdir uploads
if not exist logs mkdir logs

echo Estrutura OK.
echo.

:: ==============================================================
:: 7 - CONFIGURAR BASE DE DADOS
:: ==============================================================

echo [7/7] Configuracao da base de dados
echo.

set db=
set /p db=Deseja criar/configurar a base de dados agora? (S/N):

if /I "%db%"=="S" goto configurarDB
goto fimDB


:configurarDB
echo.
echo --- Configuracao PostgreSQL ---
echo.

set DB_HOST=
set /p DB_HOST=Host PostgreSQL (default localhost):
if "%DB_HOST%"=="" set DB_HOST=localhost

set DB_NAME=
set /p DB_NAME=Nome da base de dados:

if "%DB_NAME%"=="" (
echo.
echo ERRO: Nome da base de dados nao pode estar vazio.
pause
goto fimDB
)

set DB_USER=
set /p DB_USER=Utilizador PostgreSQL (default postgres):
if "%DB_USER%"=="" set DB_USER=postgres

set DB_PASS=
set /p DB_PASS=Password PostgreSQL:

echo.
echo A guardar configuracao...

(
echo {
echo   "servidor": {
echo     "porta": %SERVER_PORT%,
echo     "host": "localhost"
echo   },
echo   "database": {
echo     "host": "%DB_HOST%",
echo     "port": %DB_PORT%,
echo     "database": "%DB_NAME%",
echo     "user": "%DB_USER%",
echo     "password": "%DB_PASS%"
echo   }
echo }
) > config\database.json

if exist config\database.json (
echo Configuracao guardada com sucesso.
) else (
echo ERRO ao criar config\database.json
pause
goto fimDB
)

echo.

if exist scripts\setup-database.js (
echo A executar criacao da base de dados...
node scripts\setup-database.js
echo Script executado.
) else (
echo Script scripts\setup-database.js nao encontrado.
)

echo.
pause
goto fimDB


:fimDB
echo.
echo Processo de configuracao finalizado.
echo.
pause

:: ==============================================================
:: INSTALACAO FINALIZADA
:: ==============================================================

color 0A
echo ==============================================================
echo              INSTALACAO CONCLUIDA COM SUCESSO
echo ==============================================================
echo.

echo Para iniciar o sistema execute:
echo.
echo npm start
echo.

echo Ou manualmente:
echo npm run server
echo npm run dev
echo.

echo Depois abra no navegador:
echo http://localhost:%SERVER_PORT%
echo.

pause
exit