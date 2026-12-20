$ErrorActionPreference = 'SilentlyContinue'

# Honor OPEN_RATTLE_HIDE_STATUS env override (match parseBooleanEnv)
$hideResolved = $null
if ($null -ne $env:OPEN_RATTLE_HIDE_STATUS) {
  $hideVal = $env:OPEN_RATTLE_HIDE_STATUS.Trim().ToLowerInvariant()
  if ($hideVal -in @('1', 'true', 'yes', 'on')) {
    exit 0
  } elseif ($hideVal -in @('0', 'false', 'no', 'off')) {
    $hideResolved = $false
  }
}
if ($null -eq $hideResolved) {
  $cfgBase = if ($env:XDG_CONFIG_HOME) {
    Join-Path $env:XDG_CONFIG_HOME 'open-rattle'
  } elseif ($env:APPDATA) {
    Join-Path $env:APPDATA 'open-rattle'
  } else {
    Join-Path (Join-Path $env:USERPROFILE '.config') 'open-rattle'
  }
  $cfgFile = Join-Path $cfgBase 'config.json'
  if (Test-Path -LiteralPath $cfgFile -PathType Leaf) {
    $cfgRaw = Get-Content -LiteralPath $cfgFile -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
    if ($cfgRaw) {
      $cfg = $cfgRaw.TrimStart([char]0xFEFF) | ConvertFrom-Json -ErrorAction SilentlyContinue
      if ($cfg -and $cfg.hideStatus -eq $true) {
        exit 0
      }
    }
  }
}

$configDir = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $env:USERPROFILE '.claude' }
$flagFile = Join-Path $configDir '.open-rattle-active'

if (-not [string]::IsNullOrWhiteSpace($env:CLAUDE_PROJECT_DIR)) {
  $normProj = $env:CLAUDE_PROJECT_DIR
  if (Get-Command node -ErrorAction SilentlyContinue) {
    $nodeNorm = & node -e "process.stdout.write(require('path').normalize(process.argv[1]))" $env:CLAUDE_PROJECT_DIR 2>$null
    if ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrEmpty($nodeNorm)) {
      $normProj = $nodeNorm
    }
  }
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($normProj)
    $hashBytes = $sha.ComputeHash($bytes)
    $projHash = ([System.BitConverter]::ToString($hashBytes)).Replace('-', '').ToLowerInvariant()
  } finally {
    $sha.Dispose()
  }
  $candidate = Join-Path (Join-Path $configDir 'open-rattle-modes') $projHash
  if (Test-Path -LiteralPath $candidate -PathType Leaf) {
    $flagFile = $candidate
  }
}

if (-not (Test-Path -LiteralPath $flagFile -PathType Leaf)) {
  exit 0
}

$item = Get-Item -LiteralPath $flagFile -ErrorAction SilentlyContinue
if (-not $item -or $item.Length -gt 64) {
  exit 0
}

$raw = Get-Content -LiteralPath $flagFile -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
if (-not $raw) {
  exit 0
}

$mode = $raw.Trim().ToLowerInvariant()
switch ($mode) {
  'lite'   { [Console]::Write('[RATTLE:LITE]') }
  'full'   { [Console]::Write('[RATTLE:FULL]') }
  'strict' { [Console]::Write('[RATTLE:STRICT]') }
  default  { }
}

exit 0
