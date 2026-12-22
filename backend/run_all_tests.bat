@echo off
setlocal

cd /d "%~dp0"

set "FIRESTORE_EMULATOR_HOST=127.0.0.1:8080"
set "GOOGLE_CLOUD_PROJECT=demo-greennova"
set "PYTHON=venv\Scripts\python.exe"

if not exist reports mkdir reports

echo ========================================
echo GREENNOVA COMPLETE SELLER TESTING
echo ========================================

echo Checking Firestore Emulator...

"%PYTHON%" -c "import socket; socket.create_connection(('127.0.0.1',8080),5).close()"

if errorlevel 1 goto failed

echo.
echo [1/3] Individual and Community Seller Tests

"%PYTHON%" -m pytest tests -v ^
--html=reports\greennova_test_report.html ^
--self-contained-html ^
--cov=services.seller_service ^
--cov=services.inventory_service ^
--cov=schemas.seller ^
--cov=routes.seller ^
--cov=services.community_seller_service ^
--cov=schemas.community_seller ^
--cov=routes.community_seller ^
--cov-report=term-missing ^
--cov-report=html:reports\coverage

if errorlevel 1 goto failed

echo.
echo [2/3] Concurrency Stability Testing

for /L %%i in (1,1,5) do (
    echo Concurrency Round %%i of 5

    "%PYTHON%" -m pytest tests\integration\test_concurrency.py -q

    if errorlevel 1 goto failed
)

echo.
echo [3/3] Opening Reports

start "" "reports\greennova_test_report.html"
start "" "reports\coverage\index.html"

echo ========================================
echo ALL CONFIGURED TESTS PASSED
echo ========================================

endlocal
exit /b 0

:failed

echo ========================================
echo TESTING FAILED - CHECK TERMINAL OUTPUT
echo ========================================

endlocal
exit /b 1