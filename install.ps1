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

if ($args -contains '--dry-run') {
  $ParentDir = Split-Path -Parent $InstallHome
  Write-Host "[dry-run] Would ensure parent directory exists: $ParentDir"
  if (Test-Path (Join-Path $InstallHome '.git')) {
    Write-Host "[dry-run] Would update open-rattle in $InstallHome from $Source ($Ref)"
  } else {
    Write-Host "[dry-run] Would clone $Source ($Ref) into $InstallHome"
  }
  Write-Host "[dry-run] Would create CLI shim: $(Join-Path $BinDir 'open-rattle.cmd')"
  Write-Host "[dry-run] Would run: node `"$(Join-Path $InstallHome 'cli\open-rattle.js')`" install $($args -join ' ')"
  Write-Host "[dry-run] No files modified."
  return
}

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
$EscapedCliPath = $CliPath -replace '%', '%%'
$ShimContent = "@echo off`r`nchcp 65001 >nul`r`nnode `"$EscapedCliPath`" %*`r`n"
[System.IO.File]::WriteAllText($ShimPath, $ShimContent, [System.Text.UTF8Encoding]::new($false))

Write-Host "Installed CLI: $ShimPath"
$NormalizedBin = $BinDir.Trim().Trim('"').TrimEnd('\')
$PathEntries = @($env:PATH -split ';' | ForEach-Object { $_.Trim().Trim('"').TrimEnd('\') } | Where-Object { $_ })
$InPath = $PathEntries | Where-Object { $_ -ieq $NormalizedBin }
if (-not $InPath) {
  Write-Host "Note: add $BinDir to your user PATH to run 'open-rattle' directly."
}

if ($args.Count -eq 0) {
  node $CliPath install --all
} else {
  node $CliPath install @args
}
