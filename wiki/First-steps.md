You need Planaria on your computer ([Install](https://github.com/ChinmayaThakral/planaria/wiki/Install)) and one model, on your machine, on a plan or behind a key.

## 1. Connect a model

The first time, the app shows what it finds on this computer: Ollama, LM Studio, and coding agents such as Claude Code or Codex. One click connects it.

Nothing there? Open **Settings** with `Cmd+,` on a Mac or `Ctrl+,` elsewhere. [Connect models](https://github.com/ChinmayaThakral/planaria/wiki/Connect-models) says what to do for each plan, key and machine.

## 2. Open your project

Click the folder button under the message box, then **Open a folder**. In the terminal, `planaria .` does it for the folder you are in.

You can also start without a folder. The files a model writes then stay inside the app, and you can download them, or let the app copy them when you open a folder later. There is no terminal in there, so this is for trying things out.

If your project has a `CLAUDE.md` or an `AGENTS.md`, every model gets it.

## 3. Say what you want

Type it and press Enter. Shift+Enter makes a new line.

- `@` and a name pins a file, so the model has it in front of it from the start.
- Paste, drop or attach pictures.
- You can go on typing while a model works. Your message waits until the model can take it in.

## 4. Answer the cards

Before a model changes a file or runs a command, a card shows exactly what it would do.

- **Allow once** does this one thing.
- **Always allow** holds for this kind of step in this conversation. What is risky asks all the same.
- **Deny** tells the model to stop trying that and to ask you.

You can change how much it asks with the button next to the folder. See [Permissions](https://github.com/ChinmayaThakral/planaria/wiki/Permissions).

## 5. See what happened

The pane on the right has five parts:

| | |
|---|---|
| **Files** | Your project. Click a file to read it |
| **Changes** | Every file that was changed, line by line. Each one can be put back |
| **Preview** | The page you are building, or an address on this computer |
| **Tasks** | The model's list, and programs that run in the background |
| **Context** | What the model has in front of it, and what that costs |

## 6. Go back if it went wrong

Point at one of your messages and click the arrow next to it. The conversation returns to that point, and every file that was changed since then goes back to how it was. What a command did stays done.

## 7. Let another model go on

Click the name of the model under the message box and pick another one. A line says what it gets, before you send anything. That is what Planaria is for: [Switch models](https://github.com/ChinmayaThakral/planaria/wiki/Switch-models).
