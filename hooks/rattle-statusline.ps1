$ErrorActionPreference = 'SilentlyContinue'

# Honor OPEN_RATTLE_HIDE_STATUS env override
if ($null -ne $env:OPEN_RATTLE_HIDE_STATUS) {
  $hideVal = $env:OPEN_RATTLE_HIDE_STATUS.Trim().ToLowerInvariant()
  if ($hideVal -notin @('', '0', 'false', 'no', 'off')) {
    exit 0
  }
} else {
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
