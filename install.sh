#!/bin/sh
set -eu

REPO="jjongguet/open-rattle"
INSTALL_DIR="${OPEN_RATTLE_INSTALL_DIR:-$HOME/.local/bin}"
VERSION="${OPEN_RATTLE_VERSION:-latest}"

detect_target() {
  os="$(uname -s)"
  arch="$(uname -m)"

  case "$os" in
    Darwin)
      case "$arch" in
        arm64|aarch64) echo "aarch64-apple-darwin" ;;
        x86_64|amd64) echo "x86_64-apple-darwin" ;;
        *) echo "Unsupported macOS architecture: $arch" >&2; exit 1 ;;
      esac
      ;;
    Linux)
      case "$arch" in
        x86_64|amd64) echo "x86_64-unknown-linux-gnu" ;;
        aarch64|arm64) echo "aarch64-unknown-linux-gnu" ;;
        *) echo "Unsupported Linux architecture: $arch" >&2; exit 1 ;;
      esac
      ;;
    *)
      echo "Unsupported OS: $os" >&2
      echo "Windows users: download open-rattle-x86_64-pc-windows-msvc.zip from https://github.com/$REPO/releases" >&2
      exit 1
      ;;
  esac
}

verify_sha256() {
  file="$1"
  expected="$2"
  if command -v sha256sum >/dev/null 2>&1; then
    actual="$(sha256sum "$file" | awk '{print $1}')"
  elif command -v shasum >/dev/null 2>&1; then
    actual="$(shasum -a 256 "$file" | awk '{print $1}')"
  else
    echo "Error: neither sha256sum nor shasum found; refusing unverified install." >&2
    exit 1
  fi

  if [ "$actual" != "$expected" ]; then
    echo "Error: SHA-256 mismatch for $file" >&2
    echo "  expected: $expected" >&2
    echo "  actual:   $actual" >&2
    exit 1
  fi
}

main() {
  if ! command -v curl >/dev/null 2>&1; then
    echo "Error: curl is required." >&2
    exit 1
  fi

  target="$(detect_target)"
  archive="open-rattle-${target}.tar.gz"

  if [ "$VERSION" = "latest" ]; then
    base_url="https://github.com/${REPO}/releases/latest/download"
  else
    base_url="https://github.com/${REPO}/releases/download/${VERSION}"
  fi

  tmpdir="$(mktemp -d)"
  trap 'rm -rf "$tmpdir"' EXIT INT TERM

  echo "Downloading ${archive} (${VERSION})..."
  curl -fsSL "${base_url}/${archive}" -o "${tmpdir}/${archive}"
  curl -fsSL "${base_url}/SHA256SUMS.txt" -o "${tmpdir}/SHA256SUMS.txt"

  expected="$(awk -v name="$archive" '$2 == name || $2 == "*" name {print $1; exit}' "${tmpdir}/SHA256SUMS.txt")"
  if [ -z "$expected" ]; then
    echo "Error: checksum entry for ${archive} not found in SHA256SUMS.txt" >&2
    exit 1
  fi

  verify_sha256 "${tmpdir}/${archive}" "$expected"
  echo "Verified SHA-256 checksum."

  tar -xzf "${tmpdir}/${archive}" -C "$tmpdir"
  mkdir -p "$INSTALL_DIR"
  cp "${tmpdir}/open-rattle" "${INSTALL_DIR}/open-rattle"
  chmod 0755 "${INSTALL_DIR}/open-rattle"

  echo "Installed open-rattle to ${INSTALL_DIR}/open-rattle"
  case ":${PATH}:" in
    *":${INSTALL_DIR}:"*) ;;
    *)
      echo ""
      echo "Add ${INSTALL_DIR} to your PATH:"
      echo "  export PATH=\"${INSTALL_DIR}:\$PATH\""
      ;;
  esac
  echo ""
  echo "Quickstart:"
  echo "  open-rattle init --mode standard"
  echo "  open-rattle install --agent auto --scope project"
  echo "  open-rattle doctor"
}

main "$@"
