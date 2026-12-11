@echo off
REM Doble clic para cargar los datos de demo de la Feria de Proyectos (MySQL nativo, sin Docker).
REM Acepta los mismos parametros que cargar-demo-feria.ps1, por ejemplo:
REM   scripts\demo\cargar-demo-feria.cmd -CrearEsquema
REM   scripts\demo\cargar-demo-feria.cmd -Limpiar
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0cargar-demo-feria.ps1" %*
set CODIGO=%ERRORLEVEL%
echo.
pause
exit /b %CODIGO%
