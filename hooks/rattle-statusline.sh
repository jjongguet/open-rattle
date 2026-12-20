#!/bin/sh
# Honor OPEN_RATTLE_HIDE_STATUS env override
if [ -n "${OPEN_RATTLE_HIDE_STATUS+x}" ]; then
  hide_val=$(printf '%s' "$OPEN_RATTLE_HIDE_STATUS" | tr '[:upper:]' '[:lower:]' | tr -d ' \t\r\n')
  case "$hide_val" in
    ''|0|false|no|off) ;;
    *) exit 0 ;;
  esac
else
  cfg_dir="${XDG_CONFIG_HOME:+$XDG_CONFIG_HOME/open-rattle}"
  cfg_file="${cfg_dir:-$HOME/.config/open-rattle}/config.json"
  if [ -f "$cfg_file" ] && grep -Eq '"hideStatus"[[:space:]]*:[[:space:]]*true' "$cfg_file" 2>/dev/null; then
    exit 0
  fi
fi

config_dir="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
flag_file="$config_dir/.open-rattle-active"

if [ ! -f "$flag_file" ]; then
  exit 0
fi

mode=$(dd if="$flag_file" bs=64 count=1 2>/dev/null | tr -d '\r\n \t' | tr '[:upper:]' '[:lower:]')

case "$mode" in
  lite)   printf '[RATTLE:LITE]' ;;
  full)   printf '[RATTLE:FULL]' ;;
  strict) printf '[RATTLE:STRICT]' ;;
  *)      ;;
esac

exit 0
