#!/bin/sh
# Honor OPEN_RATTLE_HIDE_STATUS env override (match parseBooleanEnv)
hide_env=""
if [ -n "${OPEN_RATTLE_HIDE_STATUS+x}" ]; then
  hide_val=$(printf '%s' "$OPEN_RATTLE_HIDE_STATUS" | tr '[:upper:]' '[:lower:]' | tr -d ' \t\r\n')
  case "$hide_val" in
    1|true|yes|on) exit 0 ;;
    0|false|no|off) hide_env="0" ;;
  esac
fi
if [ -z "$hide_env" ]; then
  cfg_dir="${XDG_CONFIG_HOME:+$XDG_CONFIG_HOME/open-rattle}"
  cfg_file="${cfg_dir:-$HOME/.config/open-rattle}/config.json"
  if [ -f "$cfg_file" ] && grep -Eq '"hideStatus"[[:space:]]*:[[:space:]]*true' "$cfg_file" 2>/dev/null; then
    exit 0
  fi
fi

config_dir="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
flag_file="$config_dir/.open-rattle-active"

if [ -n "${CLAUDE_PROJECT_DIR:-}" ]; then
  case "$CLAUDE_PROJECT_DIR" in
    *[![:space:]]*)
      norm_proj="$CLAUDE_PROJECT_DIR"
      if command -v node >/dev/null 2>&1; then
        norm_proj=$(node -e "process.stdout.write(require('path').normalize(process.argv[1]))" "$CLAUDE_PROJECT_DIR" 2>/dev/null || printf '%s' "$CLAUDE_PROJECT_DIR")
      fi
      proj_hash=""
      if command -v sha256sum >/dev/null 2>&1; then
        proj_hash=$(printf '%s' "$norm_proj" | sha256sum 2>/dev/null | cut -d' ' -f1)
      elif command -v shasum >/dev/null 2>&1; then
        proj_hash=$(printf '%s' "$norm_proj" | shasum -a 256 2>/dev/null | cut -d' ' -f1)
      elif command -v openssl >/dev/null 2>&1; then
        proj_hash=$(printf '%s' "$norm_proj" | openssl dgst -sha256 2>/dev/null | sed 's/^.* //')
      fi
      case "$proj_hash" in
        [0-9a-fA-F]*)
          if [ "${#proj_hash}" -eq 64 ]; then
            candidate="$config_dir/open-rattle-modes/$proj_hash"
            if [ -f "$candidate" ]; then
              flag_file="$candidate"
            fi
          fi
          ;;
      esac
      ;;
  esac
fi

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
