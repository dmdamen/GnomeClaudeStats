# Claude Stats — GNOME Shell extension

Shows your Claude subscription limits in the top bar: the 5-hour session percentage on the panel, and every limit (session, weekly, per-model weekly, extra usage) with reset times in the dropdown.

![Top bar and dropdown](screenshots/menu.png)

![Preferences](screenshots/settings.png)

It reads the OAuth token Claude Code stores in `~/.claude/.credentials.json` and queries the same endpoint `/usage` uses. The token is only read; it is never refreshed or written. If it has expired, run `claude` once to refresh it.

## Development (everything runs in podman)

```sh
./dev build-image      # once
./dev test             # run the test suite
./dev coverage         # tests + coverage gate (>= 95% of lib/), HTML in coverage/html
./dev lint             # ESLint (GNOME Shell code style)
./dev mutants          # mutation testing of lib/ (Stryker); --diff for changes since HEAD
./dev check            # lint + coverage + mutants --diff: run before every commit
./dev smoke            # load it in a headless GNOME Shell in a container (SMOKE_LIVE=1: real API)
./dev screenshots      # regenerate screenshots/ from the live API (runs --privileged)
./dev schemas          # compile GSettings schemas
./dev pack             # build gnome-claude-stats@dmdamen.github.io.zip
./dev capture-fixture  # refresh test/fixtures/usage.json from the live API
```

All logic lives in `lib/` and is unit tested under gjs. `extension.js` and `prefs.js` are thin GNOME Shell glue.

## Install (development)

```sh
./dev schemas
ln -s "$PWD" ~/.local/share/gnome-shell/extensions/gnome-claude-stats@dmdamen.github.io
# log out and back in (Wayland), then:
gnome-extensions enable gnome-claude-stats@dmdamen.github.io
```

## License

GPL-2.0-only. See [LICENSE](LICENSE).
