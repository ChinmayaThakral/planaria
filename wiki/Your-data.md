There is no account and no telemetry. Everything is on your computer.

| What | Where |
|---|---|
| Conversations | In the app or your browser, and as a copy in `~/.planaria/sessions` |
| Conversations in the [light version](https://github.com/ChinmayaThakral/planaria/wiki/Light-version) | Only in that browser |
| Keys, machines and settings | In the app or the browser you typed them into |
| Your ChatGPT sign-in | `~/.planaria/chatgpt.json` |
| Connectors for Claude Code and other agents | `~/.planaria/agents` |
| Your project | In its folder, as always |

`~` is your home folder. On Windows that is `C:\Users\you`. Only your account can read the folder `.planaria`, but nothing in it is encrypted.

What a model reads goes to whoever runs that model. With a model on your own machine, nothing leaves it.

## A conversation is missing

The app, the command and every browser on this computer find each other's conversations through the copy. It can take a moment after a switch from one to the other: click into the window, and it looks again.

If a browser has thrown away what it kept, the conversations come back from the copy at the next start.

## Back up, or move to another computer

Copy the folder `~/.planaria/sessions`. Put it at the same place on the other computer **before** you open Planaria there for the first time, and all conversations are there. Connect your models again: keys are not in that folder, on purpose.

## Several windows

You can open the same conversation in two tabs, or in the app and in a browser. While one of them works, the others look on, and what you type there waits for you. Should it ever go on in two places at once, both versions stay, and the second one gets a (2) behind its name.

## Take a conversation out

**To go on with it on another device:** click the dots next to its name, then **Save as a file, to go on elsewhere**. The file holds every word, step and result, and none of your keys. Open it there with the file button next to **New session**, or drop it on the window. [More about this](https://github.com/ChinmayaThakral/planaria/wiki/Light-version#take-a-conversation-with-you).

**To read or share it:** `/export` saves it as Markdown, without your keys.

**To go on in the terminal**, in Claude Code, Codex or another agent, click the folder button and **Go on in the terminal**. The other way round, **Continue a session from another agent** brings one in.

## Delete

- **One conversation:** the dots next to its name, then **Delete**. Its copy goes too.
- **The copies:** switch off **Keep a copy on this computer** in Settings. That deletes them.
- **Everything:** **Reset everything** at the bottom of Settings. It deletes all conversations, settings, machines and keys in this app or browser, and all copies. This cannot be undone.
