#!/usr/bin/env bash
# Runs inside the claude-stats-shell container: starts a headless GNOME Shell,
# loads the extension and checks it renders without errors.
set -euo pipefail
UUID=claude-stats@dmdamen.github.io
export HOME=/tmp/home XDG_RUNTIME_DIR=/tmp/xdg
mkdir -p "$HOME" && mkdir -m 700 -p "$XDG_RUNTIME_DIR"
EXT="$HOME/.local/share/gnome-shell/extensions/$UUID"
mkdir -p "$EXT"
cp -r /src/metadata.json /src/extension.js /src/prefs.js /src/stylesheet.css /src/lib /src/icons /src/schemas "$EXT/"
glib-compile-schemas "$EXT/schemas"
if [ -f /creds.json ]; then mkdir -p "$HOME/.claude" && cp /creds.json "$HOME/.claude/.credentials.json"; fi

mkdir -p /run/dbus && dbus-daemon --system --fork
# Fake logind: gnome-shell refuses to start without it.
python3 -m dbusmock --template logind --system >/tmp/logind.log 2>&1 &
sleep 1

exec dbus-run-session -- bash -c '
set -euo pipefail
UUID='"$UUID"'
gsettings set org.gnome.shell enabled-extensions "[\"$UUID\"]"
gsettings set org.gnome.shell disable-extension-version-validation true
gnome-shell --headless --wayland --no-x11 --virtual-monitor 1280x800 --unsafe-mode >/tmp/shell.log 2>&1 &
SHELL_PID=$!
ev() { gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.gnome.Shell.Eval "$1"; }
for i in $(seq 60); do
  kill -0 $SHELL_PID 2>/dev/null || { echo "gnome-shell died:"; tail -30 /tmp/shell.log; exit 1; }
  ev "1" >/dev/null 2>&1 && break; sleep 0.5
done
sleep '"${SMOKE_WAIT:-4}"'
A="Main.panel.statusArea[\"$UUID\"]"
echo "state:  $(gnome-extensions info "$UUID" | grep -i state)"
echo "label:  $(ev "$A._label.text")"
ev "$A.menu.open()" >/dev/null; sleep 1
echo "rows:   $(ev "[...$A._rows.values()].map(r => r._title.text + \" \" + r._value.text + \" | \" + r._reset.text).join(\"; \")")"
echo "status: $(ev "$A._status.visible ? $A._status.label.text : \"(none)\"")"
echo "footer: $(ev "$A._footer.label.text")"
WAYLAND_DISPLAY=wayland-0 gnome-extensions prefs "$UUID" || echo "prefs: failed to open"; sleep 3
echo "prefs window: $(ev "global.get_window_actors().map(a => a.meta_window.get_title()).filter(t => t).join(\", \")")"
gnome-extensions disable "$UUID"; sleep 1
echo "after disable: $(ev "String(Main.panel.statusArea[\"$UUID\"])")"
kill $SHELL_PID 2>/dev/null; wait $SHELL_PID 2>/dev/null || true
echo "--- extension-related log lines ---"
grep -B3 -A12 -E "claude-stats|JS ERROR" /tmp/shell.log | grep -vE "dbus-daemon|dbusmock" || echo "(none)"
'
