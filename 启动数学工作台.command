#!/bin/zsh
cd -- "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then
  for exe in "$HOME"/.nvm/versions/node/*/bin/node(NOn) "$HOME"/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node; do
    if [[ -x "$exe" ]]; then
      export PATH="${exe:h}:$PATH"
      break
    fi
  done
fi
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0])>=22?0:1)'; then
  echo "请安装 22 或更高版本的 Node.js 后重新双击启动。"
  read -k 1
  exit 1
fi
exec node server.mjs --open
