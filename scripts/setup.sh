#!/bin/sh
# Installs the web and API dependencies for local development.
set -e
cd "$(dirname "$0")/.."

for candidate in python3.13 python3.12 python3.14 python3.11 python3.10 python3; do
  if command -v "$candidate" >/dev/null 2>&1 &&
    "$candidate" -c 'import sys; sys.exit(sys.version_info < (3, 10))' 2>/dev/null; then
    PYTHON=$candidate
    break
  fi
done

if [ -z "$PYTHON" ]; then
  echo "Python 3.10 or newer is required. On macOS: brew install python@3.13" >&2
  exit 1
fi

npm install
"$PYTHON" -m venv --clear .venv
.venv/bin/pip install --quiet --disable-pip-version-check -r api/requirements-dev.txt
[ -f .env.local ] || cp env.local.example .env.local

echo "Ready. Start the app with: npm run dev"
