# Contributing

Thanks for helping. Issues and pull requests are welcome; for larger changes
open an issue first, so we can agree on the settings before code is written.

## Set up

Node 18 or newer, nothing to install.

```sh
node tools/check.mjs                  # what the release runs: syntax, builds, assets
python3 -m http.server 8000           # editor at http://localhost:8000/editor/
node tools/export.mjs template /tmp/pm && cd /tmp/pm && node scripts/build.mjs --sample
```

How it fits together: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Look and
feel: [docs/design-essence.txt](docs/design-essence.txt).

## Rules

- One settings format: `settings.txt` (`key = value`). Every option lives in
  `THEME_FIELDS` / `TYPES` in `scripts/lib/settings.mjs` with a help text; the
  editor and `settings.txt` comments are built from it.
- No dependencies and no build step: the same `scripts/render.mjs` runs in
  Node and in the browser.
- Keys only as repository secrets. The editor never gets a field for a key.
- Optional data steps (Steam, market, Twitch) must never fail the build
  (`scripts/lib/optional.mjs`).
- Text from outside (GitHub, feeds, Twitch) is escaped before it reaches SVG or
  Markdown; links must be http(s).
- Examples stay generic: lorem ipsum, example.com, octocat. No personal data.
- New icons: add them to `scripts/icons.json` (24x24, Simple Icons fit), then
  run `node tools/assets.mjs`.
- Commit messages and PR titles follow
  [Conventional Commits](https://www.conventionalcommits.org/): `feat:`,
  `fix:`, `perf:` and `refactor:` on `main` publish a release.
- Repository content is in English.
