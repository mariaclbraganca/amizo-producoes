@echo off
chcp 65001 >nul
set PYTHONIOENCODING=utf-8
title PAINEL DO SITE - Alan Amizo (deixe esta janela aberta)
cd /d "%~dp0ferramentas"
echo.
echo   ==============================================
echo     PAINEL DO SITE - ALAN AMIZO
echo   ==============================================
echo     O painel vai abrir no navegador.
echo     Deixe ESTA janela aberta enquanto usa o painel.
echo     Quando terminar, e so fechar esta janela.
echo   ==============================================
set "PY=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not exist "%PY%" set "PY=python"
"%PY%" painel.py
if errorlevel 1 (
  echo.
  echo   [ERRO] O painel nao abriu. Tire um print desta tela e peca ajuda.
  pause
)
