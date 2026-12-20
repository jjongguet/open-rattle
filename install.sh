#!/usr/bin/env bash
# open-rattle one-line installer for macOS, Linux, and WSL.
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash -s -- --dry-run
#
# Environment overrides:
#   OPEN_RATTLE_HOME     Install directory (default: $HOME/.local/share/open-rattle)
#   OPEN_RATTLE_BIN_DIR  CLI symlink dir   (default: $HOME/.local/bin)
#   OPEN_RATTLE_REF      Git branch or tag (default: main)
#   OPEN_RATTLE_SOURCE   Git URL or path   (default: https://github.com/jjongguet/open-rattle.git)

set -euo pipefail

OPEN_RATTLE_HOME="${OPEN_RATTLE_HOME:-$HOME/.local/share/open-rattle}"
OPEN_RATTLE_BIN_DIR="${OPEN_RATTLE_BIN_DIR:-$HOME/.local/bin}"
OPEN_RATTLE_REF="${OPEN_RATTLE_REF:-main}"
OPEN_RATTLE_SOURCE="${OPEN_RATTLE_SOURCE:-https://github.com/jjongguet/open-rattle.git}"

DRY_RUN=0
for arg in "$@"; do
  if [ "$arg" = "--dry-run" ]; then
    DRY_RUN=1
    break
  fi
done

if [ "$DRY_RUN" -eq 1 ]; then
  echo "[dry-run] Would ensure parent directory exists: $(dirname "$OPEN_RATTLE_HOME")"
  echo "[dry-run] Would ensure bin directory exists: $OPEN_RATTLE_BIN_DIR"
  if [ -d "$OPEN_RATTLE_HOME/.git" ]; then
    echo "[dry-run] Would update open-rattle in $OPEN_RATTLE_HOME from $OPEN_RATTLE_SOURCE ($OPEN_RATTLE_REF)"
  else
    echo "[dry-run] Would clone $OPEN_RATTLE_SOURCE ($OPEN_RATTLE_REF) into $OPEN_RATTLE_HOME"
  fi
  echo "[dry-run] Would symlink $OPEN_RATTLE_HOME/cli/open-rattle.js -> $OPEN_RATTLE_BIN_DIR/open-rattle"
  echo "[dry-run] Would run: node \"$OPEN_RATTLE_HOME/cli/open-rattle.js\" install $*"
  echo "[dry-run] No files modified."
  exit 0
fi

if ! command -v node >/dev/null 2>&1; then
  echo "open-rattle: Node.js >= 18 is required. Install from https://nodejs.org" >&2
  exit 1
fi

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "open-rattle: Node.js $NODE_MAJOR is too old; please upgrade to Node.js >= 18." >&2
  exit 1
fi

if ! command -v git >/dev/null 2>&1; then
  echo "open-rattle: git is required." >&2
  exit 1
fi

mkdir -p "$(dirname "$OPEN_RATTLE_HOME")" "$OPEN_RATTLE_BIN_DIR"

if [ -d "$OPEN_RATTLE_HOME/.git" ]; then
  echo "Updating open-rattle in $OPEN_RATTLE_HOME ($OPEN_RATTLE_REF)..."
  git -C "$OPEN_RATTLE_HOME" remote set-url origin "$OPEN_RATTLE_SOURCE"
  git -C "$OPEN_RATTLE_HOME" fetch --depth 1 origin "$OPEN_RATTLE_REF"
  git -C "$OPEN_RATTLE_HOME" checkout --force FETCH_HEAD
else
  if [ -e "$OPEN_RATTLE_HOME" ]; then
    echo "open-rattle: $OPEN_RATTLE_HOME already exists and is not a git checkout." >&2
    exit 1
  fi
  echo "Cloning open-rattle into $OPEN_RATTLE_HOME ($OPEN_RATTLE_REF)..."
  git clone --depth 1 --branch "$OPEN_RATTLE_REF" "$OPEN_RATTLE_SOURCE" "$OPEN_RATTLE_HOME"
fi

chmod +x "$OPEN_RATTLE_HOME/cli/open-rattle.js"
ln -sf "$OPEN_RATTLE_HOME/cli/open-rattle.js" "$OPEN_RATTLE_BIN_DIR/open-rattle"

echo "Installed CLI: $OPEN_RATTLE_BIN_DIR/open-rattle"
case ":${PATH:-}:" in
  *":$OPEN_RATTLE_BIN_DIR:"*) ;;
  *)
    echo "Note: add $OPEN_RATTLE_BIN_DIR to your PATH (e.g. export PATH=\"$OPEN_RATTLE_BIN_DIR:\$PATH\")."
    ;;
esac

if [ "$#" -eq 0 ]; then
  node "$OPEN_RATTLE_HOME/cli/open-rattle.js" install --all
else
  node "$OPEN_RATTLE_HOME/cli/open-rattle.js" install "$@"
fi
