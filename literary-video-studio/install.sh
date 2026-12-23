#!/bin/sh
# macOS and Linux
set -e
cd "$(dirname "$0")"
if ! command -v uv >/dev/null; then
  echo "Getting the free uv installer from astral.sh ..."
  curl -LsSf https://astral.sh/uv/install.sh | sh
  PATH="$HOME/.local/bin:$PATH"
fi
[ -d .venv ] || uv venv --python 3.13 .venv
uv pip install --python .venv/bin/python -r requirements.txt
printf "Also install Whisper, an optional checker for omitted or misread words? [y/N] "
read -r a || a=n
case "$a" in [Yy]*) uv pip install --python .venv/bin/python -r requirements-whisper.txt ;; esac
echo; .venv/bin/python -m lvs.hardware
echo; echo "Finished. Start the studio with: ./start.sh"
