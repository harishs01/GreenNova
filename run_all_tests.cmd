@echo off
setlocal

cd /d "%~dp0"

echo ==================================================
echo       GREENNOVA AUTOMATED TESTING SUITE
echo ==================================================

REM ==========================================
REM CHECK BACKEND VIRTUAL ENVIRONMENT
REM ==========================================

if not exist "backend\venv\Scripts\python.exe" (
    echo ERROR: Backend virtual environment not found.
    exit /b 1
)

REM ==========================================
REM CHECK FIRESTORE EMULATOR
REM ==========================================

echo.
echo Checking local Firestore emulator...

"backend\venv\Scripts\python.exe" -c "import socket; socket.create_connection(('127.0.0.1', 8080), timeout=3).close()"

if errorlevel 1 (
    echo ERROR: Firestore Emulator is not running.
    echo Start the demo-greennova emulator on port 8080.
    exit /b 1
)

echo Firestore Emulator connection successful.

REM ==========================================
REM BACKEND AUTOMATED TESTING
REM ==========================================

echo.
echo ==================================================
echo STAGE 1 - BACKEND REGRESSION TESTING
echo ==================================================

pushd backend

set FIRESTORE_EMULATOR_HOST=127.0.0.1:8080

"venv\Scripts\python.exe" -m pytest tests -q

if errorlevel 1 (
    echo.
    echo ERROR: Backend tests failed.
    popd
    exit /b 1
)

popd

echo Backend tests passed.

REM ==========================================
REM FRONTEND AUTOMATED TESTING
REM ==========================================

echo.
echo ==================================================
echo STAGE 2 - FRONTEND MARKETPLACE TESTING
echo ==================================================

pushd frontend

if not exist "node_modules\.bin\vitest.cmd" (
    echo ERROR: Vitest dependencies not installed.
    popd
    exit /b 1
)

call node_modules\.bin\vitest.cmd run --config vitest.marketplace.config.mjs

if errorlevel 1 (
    echo.
    echo ERROR: Frontend tests failed.
    popd
    exit /b 1
)

echo Frontend tests passed.

REM ==========================================
REM FRONTEND PRODUCTION BUILD
REM ==========================================

echo.
echo ==================================================
echo STAGE 3 - FRONTEND PRODUCTION BUILD
echo ==================================================

call npm run build

if errorlevel 1 (
    echo.
    echo ERROR: Frontend production build failed.
    popd
    exit /b 1
)

popd

REM ==========================================
REM SUCCESS SUMMARY
REM ==========================================

echo.
echo ==================================================
echo           ALL CONFIGURED CHECKS PASSED
echo ==================================================
echo Backend Testing      : PASSED
echo Frontend Testing     : PASSED
echo Production Build     : PASSED
echo ==================================================

endlocal
exit /b 0