@echo off
setlocal DisableDelayedExpansion
title Werewolf
cd /d "%~dp0"

if not exist "package.json" (
  echo.
  echo   Unzip the whole folder first: right-click the ZIP, then "Extract All".
  echo.
  pause
  exit /b 1
)

rem Node.js 18 or newer: the one on this PC, or else a private copy in the "node" folder here.
set "NODE=node"
call node -e "process.exit(parseInt(process.versions.node)>=18?0:1)" >nul 2>nul
if not errorlevel 1 goto ready
set "NODE=%~dp0node\node.exe"
set "PATH=%~dp0node;%PATH%"
"%NODE%" -e "process.exit(0)" >nul 2>nul
if not errorlevel 1 goto ready

rem The official Node.js, and the SHA-256 of each file from its SHASUMS256.txt.
set "WW_DIR=%~dp0"
set "WW_VER=v24.24.0"
set "WW_ARCH=x64"
set "WW_SHA=97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"
if /i "%PROCESSOR_ARCHITECTURE%"=="x86" if not defined PROCESSOR_ARCHITEW6432 goto nonode
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "WW_ARCH=arm64"
if /i "%PROCESSOR_ARCHITEW6432%"=="ARM64" set "WW_ARCH=arm64"
if "%WW_ARCH%"=="arm64" set "WW_SHA=e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f"

echo.
echo   First start: getting Node.js from nodejs.org, about 35 MB.
echo   It goes into this folder only. Please wait...
echo.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command ^
 "$ErrorActionPreference='Stop';" ^
 "[Net.ServicePointManager]::SecurityProtocol=[Net.ServicePointManager]::SecurityProtocol -bor 3072;" ^
 "$name='node-'+$env:WW_VER+'-win-'+$env:WW_ARCH;" ^
 "$zip=$env:WW_DIR+'node-download.zip'; $tmp=$env:WW_DIR+'node-tmp'; $to=$env:WW_DIR+'node';" ^
 "if([IO.Directory]::Exists($tmp)){[IO.Directory]::Delete($tmp,$true)};" ^
 "(New-Object Net.WebClient).DownloadFile('https://nodejs.org/dist/'+$env:WW_VER+'/'+$name+'.zip',$zip);" ^
 "$s=[IO.File]::OpenRead($zip); $got=[BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($s)).Replace('-',''); $s.Close();" ^
 "if($got -ne $env:WW_SHA){[IO.File]::Delete($zip); throw 'The downloaded file is not the expected one.'};" ^
 "Add-Type -AssemblyName System.IO.Compression.FileSystem;" ^
 "$z=[IO.Compression.ZipFile]::OpenRead($zip);" ^
 "foreach($e in $z.Entries){$rel=$e.FullName.Substring($e.FullName.IndexOf('/')+1); if($rel -and -not $rel.EndsWith('/')){$out=[IO.Path]::Combine($tmp,$rel); $null=[IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($out)); [IO.Compression.ZipFileExtensions]::ExtractToFile($e,$out,$true)}};" ^
 "$z.Dispose();" ^
 "if([IO.Directory]::Exists($to)){[IO.Directory]::Delete($to,$true)};" ^
 "[IO.Directory]::Move($tmp,$to); [IO.File]::Delete($zip)"
if errorlevel 1 goto nonode
"%NODE%" -e "process.exit(0)" >nul 2>nul
if errorlevel 1 goto nonode

:ready
if exist "node_modules\three\package.json" goto play
echo.
echo   First start: getting the game parts. This takes about a minute...
echo.
if not "%NODE%"=="node" goto ownnpm
call npm install --omit=dev --no-audit --no-fund
goto installed
:ownnpm
"%NODE%" "%~dp0node\node_modules\npm\bin\npm-cli.js" install --omit=dev --no-audit --no-fund
:installed
if errorlevel 1 (
  echo.
  echo   That did not work. Check your internet connection and try again.
  echo.
  pause
  exit /b 1
)

:play
"%NODE%" play.js
echo.
echo   The game has stopped.
pause
exit /b 0

:nonode
echo.
echo   This game needs Node.js, and it is not on this PC yet.
echo   The download page opens now. Install the LTS version,
echo   then double-click "Start Werewolf" again.
echo.
if not defined NO_WINDOW start "" https://nodejs.org/en/download
pause
exit /b 1
