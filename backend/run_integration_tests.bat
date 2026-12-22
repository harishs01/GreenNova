@echo off
setlocal

cd /d "%~dp0"

set "FIRESTORE_EMULATOR_HOST=127.0.0.1:8080"
set "GOOGLE_CLOUD_PROJECT=demo-greennova"

echo ========================================
echo GreenNova Integration Testing
echo Project: %GOOGLE_CLOUD_PROJECT%
echo Emulator: %FIRESTORE_EMULATOR_HOST%
echo ========================================

if not exist reports mkdir reports

venv\Scripts\python.exe -m pytest tests\integration -v --html=reports\seller_integration_report.html --self-contained-html

set "TEST_EXIT=%ERRORLEVEL%"
endlocal & exit /b %TEST_EXIT%