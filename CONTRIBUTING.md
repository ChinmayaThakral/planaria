# Contributing to Planaria

Planaria is a coding agent that lets you change the model in the middle of a project, without
losing a word. It is new, and there is a lot to find out that one person cannot measure alone.

## Ways to help

- **Run the bench on your models** and share the table, with the number of runs and the machine.
  Results that look bad are as welcome as good ones. Use the *Bench result* form.
- **Tell us where a switch went wrong.** Which model came before, which one after, and what it did
  not know. That is the bug this project exists to prevent.
- **Try it on a machine we do not have**: a Windows computer that people work on every day, an Intel or
  AMD graphics card.
- **Correct the comparison** in the README if we got another project wrong.
- **Write code.** Issues marked `good first issue` are the place to start.

## Getting set up

You need Node.js 20.9 or newer, and Python 3 for the tests. On Windows also Git for Windows.

    npm ci                                                                # three packages: Next.js, React, React DOM
    npm run dev                                                           # http://localhost:8766
    npm install --no-save playwright && npx playwright install chromium   # once, for the tests
    npm run check                                                         # the house rules below, the rules for paths and commands
    npm run build && npm test                                             # every browser test, about four minutes
    node testing/run.mjs "some words"                                     # only the tests whose name matches
    npm run package && PLANARIA_DIST=1 npm test                           # the same tests on the package people install
    PLANARIA_BROWSER=firefox npm test                                     # the same in another engine; webkit is Safari's
    npm run web && node testing/web.mjs                                   # the light version, as plain files in web/
    npm run package && node desktop/build.mjs --app                       # the app, on a Mac or on Windows, in release/
    node testing/desktop.mjs                                              # uses that app, without showing a window

The tests start a pretend model service and a pretend agent, use the ports 8767 and 8768, and never
touch your sessions, keys or money. They refuse to run anywhere else.

Without `--app`, `desktop/build.mjs` also makes the file that people download. On Windows that needs
Inno Setup 6.

A server that you start with `npm run dev` has no browser pass, so plans and agents are off in it. To
try those, run `bin/planaria.mjs .` from your copy: it builds the app when the code is newer.

### Working with a coding agent

Coding agents are welcome. They read [AGENTS.md](AGENTS.md), which lists what each part does and the
rules that must not break. The same rules hold for people. Say in the pull request which agent and
model did the work.

## House rules

`npm run check` looks for the ones a program can see. Reviews look for the rest.

1. No placeholder or invented numbers. A value that was not measured is written as `not measured`,
   and a measured one says how often and on what.
2. No em dashes or en dashes, no curly quotes and no emoji, in code, docs or commit messages.
3. Nothing personal or secret is committed: no keys, no tokens, no `.env` files, no real
   conversations. Test keys say that they are fake.
4. No new packages. Every one of them could run code next to somebody's keys. Electron is the one
   exception, and only the desktop app contains it.
5. Original work only. Learn from other projects, name them, and copy nothing: no code, no wording,
   no pictures.
6. A change to what a model receives needs a test that compares it word for word.
7. Plain, short sentences, in the interface as well. Docs speak for the project, not for a person.

## Branches, commits and pull requests

- Changes arrive as pull requests against `main`.
- Commit subjects follow `type(scope): imperative subject`, for example
  `fix(context): keep the newest file whole in a small window`. Types are `feat`, `fix`, `refactor`,
  `test`, `docs`, `chore` and `design`.
- One subject per pull request. Say what changed, why, and how it was checked.

## Licence

By contributing you agree that your work is published under the [MIT licence](LICENSE).
