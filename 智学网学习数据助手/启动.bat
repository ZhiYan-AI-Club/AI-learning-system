@echo off
chcp 65001 >nul
title 智学网学习数据助手
cd /d "%~dp0"

echo ============================================================
echo   智学网学习数据助手
echo ------------------------------------------------------------
echo   正在启动，请稍等几秒……
echo   启动后浏览器会自动打开；如果没有自动打开，
echo   请手动在浏览器地址栏输入： http://localhost:8765
echo   （注意是 localhost，不要写成 127.0.0.1）
echo ------------------------------------------------------------
echo   用完直接关闭这个黑色窗口即可。
echo ============================================================
echo.

where python >nul 2>nul
if errorlevel 1 (
  echo [错误] 没有找到 Python。
  echo.
  echo 这个工具需要先安装 Python（免费，5 分钟搞定）：
  echo   1. 打开 https://www.python.org/downloads/
  echo   2. 点黄色的 Download Python 按钮，一路“下一步”安装
  echo   3. 安装第一屏一定要勾选 “Add python.exe to PATH”
  echo   4. 装好后重新双击本文件
  echo.
  pause
  exit /b 1
)

python server.py
echo.
echo 服务已停止，可以直接关闭窗口。
pause
