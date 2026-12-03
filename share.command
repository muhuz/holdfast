#!/bin/bash
# Starts Holdfast and makes a public link friends can open from anywhere.
# Uses a free Cloudflare quick tunnel (no account needed).
cd "$(dirname "$0")"
PORT="${PORT:-3000}"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Install it with:  brew install node"; read -r -p "Press Enter to close."; exit 1
fi
if ! command -v cloudflared >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1; then
    echo "Installing cloudflared (one time)..."; brew install cloudflared || { read -r -p "Install failed. Press Enter to close."; exit 1; }
  else
    echo "Please install cloudflared: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/"
    read -r -p "Press Enter to close."; exit 1
  fi
fi

PORT="$PORT" caffeinate -i node server.js &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
sleep 1

echo ""
echo "=================================================================="
echo "  Starting your public link. In a few seconds, look below for a"
echo "  line like  https://something-random.trycloudflare.com"
echo "  Open it, click Create a game, and send your friends the game's"
echo "  own link from the lobby (it ends in /g/ and a 4-letter code)."
echo "  Keep this window open while you play. Ctrl+C stops everything."
echo "=================================================================="
echo ""
cloudflared tunnel --no-autoupdate --url "http://localhost:$PORT" 2>&1 | while IFS= read -r line; do
  if [[ "$line" =~ (https://[a-z0-9-]+\.trycloudflare\.com) ]] && [[ "${BASH_REMATCH[1]}" != "https://api.trycloudflare.com" ]]; then
    echo ""; echo "  >>> SHARE THIS LINK:  ${BASH_REMATCH[1]}"; echo ""
  elif [[ "$line" == *ERR* ]]; then
    echo "$line"
  fi
done
