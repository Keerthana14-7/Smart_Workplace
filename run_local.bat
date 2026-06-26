@echo off
setlocal enabledelayedexpansion

rem Change to the project folder even if launched from another location
cd /d "%~dp0"

rem --- Database configuration (edit if needed) ---
set "DB_HOST=localhost"
set "DB_USER=root"
set "DB_PASSWORD=k33rth@n@"
set "DB_NAME=smart_workplace"
set "SECRET_KEY=smart-workplace-secret-key-12345"

rem --- Create virtual environment if missing ---
if not exist venv\Scripts\python.exe (
    echo Creating virtual environment...
    python -m venv venv
    if errorlevel 1 goto NoPython
)

rem --- Activate the virtual environment in this script ---
call venv\Scripts\activate.bat

echo Installing dependencies...
python -m pip install --upgrade pip >nul 2>&1
python -m pip install -r requirements.txt
if errorlevel 1 (
    echo Failed to install dependencies.
    pause
    goto :eof
)

echo Initializing database...
python database\init_db.py
if errorlevel 1 (
    echo Database initialization failed. Check MySQL connection settings.
    pause
    goto :eof
)

echo Starting Flask application...
python app.py

goto :eof

:NoPython
echo Python is not installed or not available on the PATH.
echo Install Python 3.9+ and try again.
pause

endlocal
