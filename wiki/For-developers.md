Start with [CONTRIBUTING.md](https://github.com/ChinmayaThakral/planaria/blob/main/CONTRIBUTING.md), and with [AGENTS.md](https://github.com/ChinmayaThakral/planaria/blob/main/AGENTS.md) if a coding agent does the work. Issues marked [good first issue](https://github.com/ChinmayaThakral/planaria/labels/good%20first%20issue) are a place to begin.

## Run it

```bash
git clone https://github.com/ChinmayaThakral/planaria && cd planaria
npm ci && npm run dev        # http://localhost:8766
```

Started like this there is no secret pass, so plans and agents are off. To try those, build it and use the command:

```bash
npm run package && node bin/planaria.mjs .
```

## Test it

```bash
# Once
npm install --no-save playwright && npx playwright install chromium

# The house rules, and everything that can be tested without a browser
npm run check

# All tests in the browser, with a pretend model. Then only the ones with a certain word
npm run build && npm test
npm test "goal"

# The same on the package that people install
npm run package && PLANARIA_DIST=1 npm test
```

The tests use ports 8767 and 8768 and a pretend model written in Python 3. They never touch your sessions, keys or money.

## The light version

```bash
npm run web && node testing/web.mjs
```

The first command writes the page as plain files into `web/`, the second one tries it the way GitHub Pages serves it.

## The apps

```bash
npm run package && node desktop/build.mjs --app
node testing/desktop.mjs
```

The first line puts the app into `release/`, the second one tries it without showing a window. Without `--app` it also makes the disk image or the installer. The installer needs Windows and [Inno Setup 6](https://jrsoftware.org/isdl.php). GitHub builds and tries all four for every change that concerns them.

## Where things are

| Folder | What is in it |
|---|---|
| `app/`, `components/` | What you see. No logic of its own |
| `lib/` | The agent: models, context, tools, sessions, goals, teams, the bench |
| `lib/server/` | The hands: files, commands, web, sign-in, agents, copies |
| `bin/` | The `planaria` command |
| `desktop/` | The window around all of it |
| `testing/` | The pretend model and agent, and the tests |
| `docs/` | The guides |
| `wiki/` | These pages |

## A release

1. The same version in `package.json`, `lib/version.js`, `docs/index.html` and `CHANGELOG.md`. `npm run check` compares them.
2. Everything green on GitHub, then a tag such as `v0.2.0`.
3. The workflow **Release** builds the package and the apps from that tag, tries them once more, and puts them on the release page with their fingerprints.
4. Then the workflow **Pages** builds the light version from the same tag and puts it next to the project page.

## This wiki

It is made from the folder `wiki/` in the repository. Changes that are made here in the browser are written over, so send a pull request instead.
