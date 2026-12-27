#!/usr/bin/env bash
# RTK (github.com/rtk-ai/rtk) for cloud sessions. A PC has RTK installed globally, so this does nothing there.
# `install` runs at session start; `hook` runs before each Bash command. Both fail open: commands then run as usual.
[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0

VERSION=v1.4.0
SHA256=de84bd34266d0bcf78b7a33c94e603611ad29df3eacf8cc24cec411466d141c9

case "$1" in
install)
  command -v rtk >/dev/null && exit 0
  [ "$(uname -m)" = "x86_64" ] || exit 0
  bin=/usr/local/bin
  if [ ! -w "$bin" ]; then
    bin="$HOME/.local/bin"
    mkdir -p "$bin"
    [ -n "$CLAUDE_ENV_FILE" ] && echo "export PATH=\"$bin:\$PATH\"" >>"$CLAUDE_ENV_FILE"
  fi
  tmp=$(mktemp -d)
  url="https://github.com/rtk-ai/rtk/releases/download/$VERSION/rtk-x86_64-unknown-linux-musl.tar.gz"
  if curl -fsSL --max-time 60 -o "$tmp/rtk.tar.gz" "$url" &&
    echo "$SHA256  $tmp/rtk.tar.gz" | sha256sum -c --status &&
    tar -xzf "$tmp/rtk.tar.gz" -C "$bin" rtk; then
    # Lint output keeps its line numbers, and searches are cut off less often.
    "$bin/rtk" config --create >/dev/null 2>&1
    cfg="${XDG_CONFIG_HOME:-$HOME/.config}/rtk/config.toml"
    [ -f "$cfg" ] && sed -i \
      -e 's/^exclude_commands = \[\]/exclude_commands = ["npm run lint", "npx eslint", "eslint"]/' \
      -e 's/^grep_max_per_file = .*/grep_max_per_file = 100/' \
      -e 's/^status_max_files = .*/status_max_files = 50/' "$cfg"
  else
    echo "RTK was not installed (download or checksum failed); commands run unfiltered."
  fi
  rm -rf "$tmp"
  ;;
hook)
  command -v rtk >/dev/null && exec rtk hook claude
  ;;
esac
exit 0
