#!/usr/bin/env bash
# Lançador do MAESTRO
APP_DIR="$(dirname "$(readlink -f "$0")")"
PID_FILE="${XDG_CONFIG_HOME:-$HOME/.config}/maestro/maestro.pid"

is_maestro_pid() {
  local pid="$1"
  [[ "$pid" =~ ^[0-9]+$ ]] || return 1
  kill -0 "$pid" 2>/dev/null || return 1
  [[ -r "/proc/$pid/cmdline" ]] || return 1
  tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null | grep -Fq "$APP_DIR"
}

if [[ -r "$PID_FILE" ]]; then
  pid="$(cat "$PID_FILE" 2>/dev/null)"
  if is_maestro_pid "$pid"; then
    if [[ " $* " != *" --hidden "* ]]; then
      kill -USR2 "$pid" 2>/dev/null || true
    fi
    exit 0
  fi
  rm -f "$PID_FILE"
fi

cd "$APP_DIR"
unset ELECTRON_RUN_AS_NODE
exec ./node_modules/.bin/electron --class=maestro --disable-vulkan --disable-gpu --disable-gpu-compositing --ozone-platform=x11 . "$@"
