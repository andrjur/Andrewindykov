@echo off
echo ====================================
echo Building Socionics Web Applet
echo ====================================
echo.
echo Step 1: Installing dependencies...
call npm install
if %ERRORLEVEL% neq 0 (
    echo.
    echo Error: npm install failed.
    pause
    exit /b %ERRORLEVEL%
)
echo.
echo Step 2: Building application...
call npm run build
if %ERRORLEVEL% neq 0 (
    echo.
    echo Error: npm run build failed.
    pause
    exit /b %ERRORLEVEL%
)
echo.
echo Build succeeded!
pause
