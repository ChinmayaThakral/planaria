## In the message box

| Command | What it does |
|---|---|
| `/goal All tests pass` | Sets a goal. Every model works on until it is reached. `/goal off` drops it |
| `/team Which way is better?` | Asks all models of your team at the same time |
| `/model qwen` | Switches the model. `/model -` goes back to the one before |
| `/mode accept` | How much it asks: `ask`, `accept`, `plan` or `bypass` |
| `/context balanced` | How much is loaded before the model asks for it: `off`, `balanced` or `aggressive` |
| `/compact` | Replaces the conversation so far with a summary, for the model. You still see all of it |
| `/clear` | Starts this conversation over. Files stay |
| `/export` | Saves the conversation as Markdown |
| `/settings` | Opens the settings |
| `/theme dark` | `light`, `dark` or `system` |
| `/help` | Shows all of this |
| `@name` | Pins a file, so that the model has it in front of it |

## Shortcuts

On Windows and Linux, take Ctrl for Cmd.

| Keys | What they do |
|---|---|
| Enter | Send. On a phone or a tablet it makes a new line, and the arrow sends |
| Shift+Enter | New line |
| Cmd+Enter | Send, on every device |
| Esc | Closes a dialog, then a menu, then stops the work |
| Cmd+Shift+M | Switch the model |
| Cmd+Shift+K | Back to the model before, and forth again |
| Cmd+Shift+O | New session |
| Cmd+B | Show or hide the sidebar |
| Cmd+, | Settings |

## In the terminal

| Command | What it does |
|---|---|
| `planaria .` | Opens the folder you are in |
| `planaria path/to/project` | Opens that folder |
| `planaria` | Opens the app |
| `planaria -w .` | The same in a window of its own. Needs Chrome, Edge or Brave |
| `planaria stop` | Stops the server and everything it started |
| `planaria restart` | Stops it and starts it again |
| `planaria status` | Says whether it is running |
| `planaria log` | Shows the last lines the server wrote |
| `planaria --version` | Says which version you have |
