# AGENTS.md

Instructions for any coding agent working in this repository: Claude Code, Codex CLI, OpenCode or
Planaria itself. Humans are welcome to read it too.

Next.js (App Router) and React in plain JavaScript. No UI library, no database, no other packages. Keep it that way: every dependency can run code next to the user's keys. The one exception is the desktop app, which holds Electron and npm. Both have a fixed version and hash in `desktop/build.mjs`, and neither is in `package.json`.

- `lib/core.js`: state, the agent loop, permissions, bench. Components only read `state` and call its functions.
- `lib/store.js`: conversations in the browser's large store, one record per message or step. Settings and keys stay in localStorage. `lib/copies.js` and `lib/server/copies.js`: the second copy in `~/.planaria/sessions`. `lib/server/alone.js`: the app and the command each have a server, and what both must not do at once goes through it. `lib/claims.js`: which window works in a conversation. `lib/versions.js`: which of two versions holds the other one.
- `lib/models.js`: everything that talks to a model server (`lib/responses.js`: the format of a ChatGPT plan). `lib/context.js`: what a model gets to see. `lib/tools.js`: the tools and when they ask.
- `lib/goal.js`: the words about a goal, and what a reply says about it. `lib/team.js`: who gets which part, what a member is told, and the reports. The work itself is done by the ordinary loop in `core.js`, for a member in a view on the session (`laneOf`).
- `lib/shelf.js`: the models that **Get a model** offers. Names and sizes are checked, not guessed.
- `lib/agents.js`: handing the conversation to a coding agent such as Claude Code, and recording what it does.
- `lib/server/local.js` and `web.js`: the hands. `chatgpt.js`: the sign-in. `agents.js`: starting installed agents (Agent Client Protocol). `processes.js`: programs this app starts. `windows.js`: what is different on Windows. Reached only through `POST /api/local`.
- `bin/planaria.mjs`: the command. `scripts/package.mjs`: makes `dist/`, the copy that runs without installing anything.
- `desktop/`: the app for macOS and Windows, a window around the same page and server. `main.js` opens it, `preload.cjs` lists what the page may ask of it, `build.mjs` and `setup.iss` make the files people download.
- `scripts/web.mjs`: makes `web/`, the light version for a browser, without `app/api` and `lib/server`. `WEB` in `lib/text.js` says which of the two runs. `lib/policy.js`: what the page and its frames may load, for both. `lib/carry.js`: a conversation as a file, there and back.
- `public/sandbox/`: pages for code a model wrote. `testing/`: a pretend model server, a pretend agent and the browser tests.

## Rules that must not break

1. Every local operation runs behind `guard()`, and behind the browser pass when `PLANARIA_PASS` is set. No CORS headers, no other methods, only 127.0.0.1. The pass never goes into an address, a log or a process argument: `bin/planaria.mjs` and `desktop/main.js` hand over a code that works once.
2. A key goes only to its own provider's address, and never into code, logs, errors, exports, addresses or the local server. Show at most its last 4 characters. `redirect: 'error'` stays.
3. Every path goes through `inside()`, after links are resolved. `.git` and this app's own folder cannot be written by a model.
4. `commandRisks`, secret files, autorun files and made-up addresses ask in every mode but Bypass, whatever was allowed before.
5. Everything from a model, file, page or command is untrusted. Never use `innerHTML` in the app. The sandbox frames never get `allow-same-origin`, and their rules live in `lib/policy.js`.
6. The conversation is stored whole, never shortened to make room, and handed over word for word. A model writes a summary only when the user asks for it or chose it in Settings. Nothing tells a model that it replaced another one. The one exception is "Results first", which people switch on themselves: then a stronger model gets a log of the weaker one's steps, still word for word.
7. Text a model reads may contain calls. A call that is copied from what it read is a quotation and must not run (`parseTextCalls`).
8. The tokens of the ChatGPT sign-in stay in `chatgpt.js` and its file. Never send them to the page, and never log them. Use only OpenAI's documented addresses, and keep the client registration as it is.
9. Claude, Grok, Google and other plans work only through the owner's program as it is installed. Never ask for, read, copy or store their sign-ins, and never call their services with them.
10. Plans and agents need the browser pass. `PLANARIA_TESTING` lifts that for the tests and is set nowhere else. An agent only ever gets a one-time yes. What is always allowed is remembered here.
11. A connector for an agent has a fixed version and is installed without its scripts. Read its changes before you raise the version.
12. When another model steps in (planner, helper, the list for when one is not available), a rule that counts decides, never a model. A quiet line in the conversation says what happened and why.
13. Nothing that was said gets lost when a conversation is open in several windows, or in the app and a browser. A window claims it before it works in it, a save never writes over a version it does not know, and if both went on, both stay (`testing/two.mjs`).
14. A member of a team never starts from nothing: it gets the whole conversation, its part and what the others do. Its steps carry the name of its lane (`it.lane`), so the main line stays a valid conversation (`lineOf`), and reports are computed from the steps, never written by another model.
15. The window of the desktop app shows only the app's own page, without Node.js in it. Links open in the browser. `desktop/main.js` answers the page itself and never a frame in it, because the frames run code that a model wrote.
16. The light version has no server. It never asks for one, loads nothing from another address and does not start inside another page. A conversation file holds no keys, and what it says about folders and permissions counts for nothing until the user agrees (`testing/web.mjs`).

## Working on it

- `npm run dev` for port 8766, `npm run check && npm run build && npm test` before you call something done, and `npm run package && PLANARIA_DIST=1 npm test` before a release. The tests refuse any port but 8767.
- After a change in `desktop/`, `lib/server/` or `scripts/package.mjs`: `npm run package && node desktop/build.mjs --app && node testing/desktop.mjs`, on a Mac or on Windows. It uses the finished app without showing a window.
- `npm run web && node testing/web.mjs` tries the light version as plain files, the way GitHub Pages serves it.
- Rules for paths and commands are the same on every system, so `testing/rules.mjs` checks what Windows needs on a Mac as well. `npm run check` runs it. `testing/windows.mjs` runs on Windows only.
- Add a test for each change in `testing/runner.js`, and a scripted prompt in `testing/mock_server.py` or `testing/mock_agent.mjs` if the other side has to do something new. Never call a paid model in a test.
- Next.js changes between versions. When unsure, read `node_modules/next/dist/docs/`, not memory.
- Write interface text in plain, short sentences.
- No em or en dashes, no curly quotes, no emoji. A number that was not measured is written as `not measured`. Commit subjects follow `type(scope): imperative subject`, without trailers.
