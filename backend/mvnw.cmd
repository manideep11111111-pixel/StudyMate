@REM Maven wrapper batch script for Windows
@echo off
setlocal
where mvn >nul 2>nul
if %ERRORLEVEL% equ 0 (
    mvn %*
) else (
    where java >nul 2>nul
    if %ERRORLEVEL% neq 0 (
        echo Error: Java runtime not found. Please install Java 17+.
        exit /b 1
    )
    java -jar %~dp0\.mvn\wrapper\maven-wrapper.jar %*
)
