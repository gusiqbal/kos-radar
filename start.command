#!/bin/zsh
set -e
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  for runtime in "$HOME"/.nvm/versions/node/v24*/bin; do
    if [[ -x "$runtime/node" ]]; then
      export PATH="$runtime:$PATH"
      break
    fi
  done
fi
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 24+ diperlukan. Pasang Node.js, lalu buka kembali file ini."
  read
  exit 1
fi
echo "Buka http://127.0.0.1:4317 setelah server siap. Ctrl+C untuk berhenti."
exec npm start
