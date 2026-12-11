@echo off
rem Atajo para Windows: scripts\demo\simular <comando> [argumento]
rem Ejemplos: simular estado | simular caida asistencia | simular reconectar asistencia | simular reenvio | simular concurrencia
node "%~dp0simular-demo.mjs" %*
