#!/bin/bash
# Install the NHP Pi workflow package globally.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PI_AGENT_DIR="${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}"
DRY_RUN=false

for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=true ;;
    -h|--help)
      echo "Usage: ./install.sh [--dry-run]"
      exit 0
      ;;
    *)
      echo "Unknown argument: $arg" >&2
      exit 1
      ;;
  esac
done

echo "NHP Pi workflow installer"
echo "Source: $SCRIPT_DIR"
echo "Pi agent dir: $PI_AGENT_DIR"
echo ""

if $DRY_RUN; then
  echo "[dry-run] pi install $SCRIPT_DIR"
  echo "[dry-run] mkdir -p $PI_AGENT_DIR"
  echo "[dry-run] ln -sfn $SCRIPT_DIR/AGENTS.md $PI_AGENT_DIR/AGENTS.md"
else
  pi install "$SCRIPT_DIR"
  mkdir -p "$PI_AGENT_DIR"
  ln -sfn "$SCRIPT_DIR/AGENTS.md" "$PI_AGENT_DIR/AGENTS.md"
fi

echo ""
echo "Done. Suggested shell env:"
echo "  bash/zsh: export PI_WORKFLOW_DIR=\"$SCRIPT_DIR\""
echo "  fish:     set -gx PI_WORKFLOW_DIR $SCRIPT_DIR"
