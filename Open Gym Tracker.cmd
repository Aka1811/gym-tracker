@echo off
rem Double-click this file to start the Gym Tracker and open it in your browser.
rem Keep the black window open while you use the app; close it to stop.
title Gym Tracker
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Open
