A model can only do what you let it. You choose how much it asks with the button next to the folder, or with `/mode`.

| Mode | What goes through by itself | What asks first |
|---|---|---|
| **Ask before changes** (`/mode ask`) | Reading files in your folder | Every change, command and web request |
| **Accept edits** (`/mode accept`) | Reading and changing files, looking things up on the web | Commands and scripts |
| **Plan only** (`/mode plan`) | Reading files, looking things up on the web | Changes and commands are not possible at all |
| **Bypass** (`/mode bypass`) | Everything | Nothing |

New conversations start with the mode you choose in Settings. Bypass cannot be chosen there on purpose.

## What always asks

These ask in every mode except Bypass, also after **Always allow**:

- deleting something
- sending data out
- reading files that hold passwords or keys
- administrator rights
- a web address that the model made up itself

The card says why it asks. Read a command before you allow it: it runs with your full rights, and there is no container around it.

## What a model can never do here

- Reach files outside of the folder you opened, with its tools for files. A command you allow can, so look at it.
- See the keys of your services. They go only to the service they belong to.

Your home folder, the whole disk and the folders of the system cannot be opened as a project, so nothing in there is in reach by accident.

## Claude Code, Codex and other agents

They bring their own tools and their own settings. What they ask for, Planaria asks you, with the same cards. Only reading inside of your folder needs no OK. What you have allowed them for good in their own settings, they do without asking, and if one changes a file that way, a line in the conversation says so.

A project can bring settings for such agents, and those can start programs. So before an agent works in such a folder for the first time, a card shows you these files and asks whether you trust them. If they change, it asks again.

## Models without refusals

A model that refuses nothing also follows an order that a stranger has hidden in a file or on a web page. Leave it on **Ask before changes**. Planaria says so once more before you turn that off.

[What protects you, and what does not](https://github.com/ChinmayaThakral/planaria/blob/main/docs/safety.md).
