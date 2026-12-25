@echo off
rem Android APK (arm64 + armv7), signed when src-tauri\gen\android\keystore.properties exists
call "D:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat" >nul
set JAVA_HOME=D:\AndroidDev\jdk17
set ANDROID_HOME=D:\AndroidDev\sdk
set NDK_HOME=D:\AndroidDev\sdk\ndk\27.2.12479018
set GRADLE_USER_HOME=D:\AndroidDev\gradle
set TMP=D:\AndroidDev\tmp
set TEMP=D:\AndroidDev\tmp
set JAVA_TOOL_OPTIONS=-Djdk.net.unixdomain.tmpdir=D:\AndroidDev\tmp -Djava.io.tmpdir=D:\AndroidDev\tmp
set PATH=%JAVA_HOME%\bin;%ANDROID_HOME%\cmake\3.22.1\bin;%PATH%
set CARGO_BUILD_JOBS=2
cd /d "%~dp0"
call npx tauri android build --apk --target aarch64 --target armv7 --ci
set RC=%ERRORLEVEL%
call "%~dp0src-tauri\gen\android\gradlew.bat" --stop >nul 2>&1
exit /b %RC%
