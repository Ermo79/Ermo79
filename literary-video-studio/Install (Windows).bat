@echo off
cd /d "%~dp0"
echo Installing Literary Video Studio. Everything here is free.
where uv >nul 2>nul
if errorlevel 1 (
  echo Getting the free "uv" installer from astral.sh ...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://astral.sh/uv/install.ps1 | iex"
  set "PATH=%USERPROFILE%\.local\bin;%PATH%"
)
if not exist .venv uv venv --python 3.13 .venv || goto :fail
uv pip install --python .venv\Scripts\python.exe -r requirements.txt || goto :fail
choice /M "Also install Whisper, an optional checker for omitted or misread words"
if errorlevel 2 goto :done
uv pip install --python .venv\Scripts\python.exe -r requirements-whisper.txt || goto :fail
:done
echo.
echo Your computer:
.venv\Scripts\python.exe -m lvs.hardware
echo.
echo Finished. Double-click "Start (Windows).bat" to open the studio.
pause
exit /b 0
:fail
echo.
echo Installation stopped. Please copy the messages above when asking for help.
pause
exit /b 1
