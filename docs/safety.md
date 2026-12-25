# Safety

This app runs commands on your computer because a model asked for them. Here is what stands between the two, and what does not.

## What protects you

- **Websites cannot reach the server.** It listens on 127.0.0.1 and refuses every request with a foreign host or origin, without the app's header, or that came through a tunnel.
- **Other programs cannot use it either.** The `planaria` command gives your browser a secret pass, through a code that works once. Another account on the same computer, a container or a sandboxed app can reach the port, but gets nothing without the pass. The pass is in `~/.planaria/server.pass`, which only your account can read. The app makes a new one at every start.
- **Your ChatGPT sign-in never reaches the browser.** The local server keeps it in `~/.planaria/chatgpt.json`, which only your account can read, and sends it to OpenAI alone. Sign out in Settings, or cut the app off in ChatGPT's own settings.
- **Keys stay in the app, or in the browser you typed them into.** They go only to the service they belong to, never to the local server, a log, an export or the model. Settings shows the last four characters.
- **Signing in with OpenRouter makes a key of its own** for this app, which you can limit and delete there. It arrives as a code, and the code is worth nothing without a secret that only the page has.
- **Files stay inside the folder you opened**, also when links point elsewhere. The whole disk, your home folder and the folders of the system cannot be opened.
- **Some things always ask**, even after "Always allow": deleting, sending data out, reading files that hold keys, administrator rights, and web addresses the model made up. Only Bypass skips that.
- **Pages and scripts a model writes run in a sealed frame**, without access to the app, your files or, unless you allow it, the internet.
- **What held keys is not passed around.** The output of a step that read passwords or keys stays with the service you allowed it for. After a swap to another hosted model it is left out, and the values are covered wherever they were repeated. The same goes for the members of a team.
- **The window of the app shows nothing but the app.** Links open in your browser. If another program is on its port, the app does not open.
- **What a command started ends with it**, and all of it ends with the app or `planaria stop`. On Windows, commands run in the bash of Git for Windows, and a small helper in PowerShell holds together what they start.
- **No telemetry, no accounts, no extra packages.** Next.js and React are all there is. The app adds Electron, which is its window, and npm, which gets the connectors, both in a fixed version. Connectors for agents are installed only when you press Connect, in a fixed version and without their install scripts.

## What it cannot do for you

- **An approved command runs with your full rights.** There is no container around it. Read a command before you allow it, and use Bypass only on a machine you could afford to lose.
- **Agents such as Claude Code run with your rights and follow their own settings.** What they ask for, this app asks you, apart from reading inside the folder. What you have allowed them for good in their own settings, they do without asking. If one changes a file that way, a line in the conversation says so. OpenCode comes with everything allowed, so this app starts it with the rule to ask for changes, commands, the web, and anything outside of the folder. If a project brings settings for them, you see those first, because they can start programs. This app's rules about files with keys do not bind them.
- **What a model reads goes to whoever runs that model.** On your own machines nothing leaves. For OpenRouter there is a setting to use only hosts that do not keep or train on your data. A helper, a planner, the members of a team and the models on your "not available" list get the whole conversation too, so choose them with that in mind.
- **Keys and sessions are not encrypted.** Keys are in the browser's storage, sessions there and as a copy in `~/.planaria/sessions`. Someone who can use your account on this computer can read them. So could a program that already runs on your computer and takes over port 8766 while the `planaria` command is not running.
- **The app is not signed**, so neither Apple nor Microsoft has looked at it. GitHub builds it from the code of the release and lists the fingerprint of each file in `SHA256SUMS.txt` on the release page. `shasum -a 256` on a Mac and `certutil -hashfile <file> SHA256` on Windows show the one of the file you have.
- **The app does not update itself.** It holds a whole browser, and browsers need fixes. Look for a newer version now and then, the **Help** menu leads there.
- **Abliterated models refuse nothing.** That includes harmful orders hidden in a web page or a file. Keep them in "Ask before changes". The app says so again before you turn approvals off for one. [Measured here](deepseek.md#measured-here).

## The light version

The [light version in the browser](web.md) has no server on your computer. So it cannot reach your folders, run a command or use a plan, and what is said about those above does not concern it. [What is different there](web.md#what-is-different-for-your-safety).

A conversation that was saved as a file holds none of the keys you typed into the app. Everything else in it can be read by whoever has the file.

## Good habits

Give each service its own key with a low spending limit, so a leaked key costs little.

If you start the app by hand (`npm start`) instead of with the command, there is no pass. That is fine on a computer only you use. Plans and agents are off then, because any program on the computer could spend them.
