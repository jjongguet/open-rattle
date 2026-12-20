# open-rattle one-line installer for Windows PowerShell.
#
# Usage:
#   irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
#
# Environment overrides:
#   OPEN_RATTLE_HOME    Install directory (default: $env:LOCALAPPDATA\open-rattle)
#   OPEN_RATTLE_REF     Git branch or tag (default: main)
#   OPEN_RATTLE_SOURCE  Git URL or path   (default: https://github.com/jjongguet/open-rattle.git)

$ErrorActionPreference = 'Stop'

$InstallHome = if ($env:OPEN_RATTLE_HOME) { $env:OPEN_RATTLE_HOME } else { Join-Path $env:LOCALAPPDATA 'open-rattle' }
$Ref = if ($env:OPEN_RATTLE_REF) { $env:OPEN_RATTLE_REF } else { 'main' }
$Source = if ($env:OPEN_RATTLE_SOURCE) { $env:OPEN_RATTLE_SOURCE } else { 'https://github.com/jjongguet/open-rattle.git' }
$BinDir = Join-Path $InstallHome 'bin'

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw 'open-rattle: Node.js >= 18 is required. Install from https://nodejs.org'
}

$NodeMajor = [int](node -p "process.versions.node.split('.')[0]")
if ($NodeMajor -lt 18) {
  throw "open-rattle: Node.js $NodeMajor is too old; please upgrade to Node.js >= 18."
}

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  throw 'open-rattle: git is required.'
}

$ParentDir = Split-Path -Parent $InstallHome
if (-not (Test-Path $ParentDir)) {
  New-Item -ItemType Directory -Path $ParentDir -Force | Out-Null
}

if (Test-Path (Join-Path $InstallHome '.git')) {
  Write-Host "Updating open-rattle in $InstallHome ($Ref)..."
  git -C $InstallHome remote set-url origin $Source
  git -C $InstallHome fetch --depth 1 origin $Ref
  git -C $InstallHome checkout --force FETCH_HEAD
} else {
  if (Test-Path $InstallHome) {
    throw "open-rattle: $InstallHome already exists and is not a git checkout."
  }
  Write-Host "Cloning open-rattle into $InstallHome ($Ref)..."
  git clone --depth 1 --branch $Ref $Source $InstallHome
}

New-Item -ItemType Directory -Path $BinDir -Force | Out-Null
$ShimPath = Join-Path $BinDir 'open-rattle.cmd'
$CliPath = Join-Path $InstallHome 'cli\open-rattle.js'
Set-Content -Path $ShimPath -Value "@echo off`r`nnode `"$CliPath`" %*`r`n" -Encoding ASCII

Write-Host "Installed CLI: $ShimPath"
if ($env:PATH -notlike "*$BinDir*") {
  Write-Host "Note: add $BinDir to your user PATH to run 'open-rattle' directly."
}

if ($args.Count -eq 0) {
  node $CliPath install --all
} else {
  node $CliPath install @args
}
