# What a model gets to see

## Swapping models in the middle of a job

Click the model name under the message box, press Cmd+Shift+M, or type `/model qwen`. Cmd+Shift+K goes back to the model before, and forth again. This also works while a model is at work: the new one goes on after the step that is running.

- **You see it before you send.** After a switch, a line under the conversation says what the new model gets: how many messages and steps, how many tokens, and what does not fit.
- **Everything goes along, word for word**: every message, tool call, result and file, and what the last model was thinking. Nothing is summarised, and nothing tells the model that it is new here.
- **Coming back is cheap.** Each model gets the same beginning as last time, so a service can reuse what it has already read. An agent such as Claude Code only gets what is new.
- **Pictures too**, each at its place, for every model that can look at them. The others read that there was one, and what was said about it.
- **If a window is smaller**, the model gets as much as fits, word for word: first what you wrote, then the answers and the newest steps, last the bulky output of old ones. Nothing disappears without a word. Where something had no room, it reads which steps stood there, which files they changed and how its task list stands. All of it is in a log, and it can look up every word there, by number or by searching. With a model that has more room, everything is back.
- **What held passwords or keys stays with the service you allowed it for.** The next hosted model is told that something is missing, and the values are covered wherever they were repeated.

Conversations are kept whole in the large storage of your browser, one record for each message and step. Nothing is shortened to make room, however long a project gets. Settings shows how much they take.

A browser may clear what a page keeps, so there is a second copy in `~/.planaria/sessions`, which only your account can read. If the browser has forgotten everything, or you open the app in another one, the sessions come back from there. A session that you delete is deleted there too. The copy can be switched off in Settings, which deletes it.

**Several windows.** The same conversation can be open in two tabs, or in the app and in a browser. While one of them works, the others look on, and what you type there waits for you. If you went on in the app, a browser shows it as soon as you come back to it. Should a conversation ever go on in two places at once, both versions stay, the second one under a new name.

Each reply shows which model wrote it. **Going back:** point at one of your messages and press the arrow next to it. The conversation returns to that point, and every file changed since then goes back to how it was. What commands did stays done.

## Every step, or results first

By default every model gets every step. In the Context tab you can change that for one case: when a stronger model takes over from a weaker one.

| | What the stronger model gets |
|---|---|
| Every step (at the start) | The whole conversation, word for word |
| Results first | Your messages, the answers, the changed files and the last results. Every step stays in a log, word for word. The model has a tool to look up any of them, and an agent gets the log as a file |

The reason is in two studies. In [The Handoff Tax](https://arxiv.org/abs/2608.24358), strong coding models that took over did better without the weaker model's steps, and small ones that took over did worse without the stronger model's. [AgentBaton](https://arxiv.org/abs/2610.35959) found that a log to look things up in did as well or better for the strong model in most cases. The first study also shows the price of switching at all: a job a strong model takes over halfway usually ends worse than one it did from the start. Measure it on your own work.

## Several models on one job

For a goal that every model works on, and for a team that works at the same time, see [One goal, several models](team.md).

The following are in the Context tab. When one of them speaks up, a quiet line in the conversation says so.

- **A stronger model plans first.** It looks around with read-only rules and writes the plan. Your model then does the work.
- **When your model gets stuck**, a stronger one finishes that request, and with your next message yours is back. Stuck means: three edits or four runs failed in a row, the same call came back with the same result four times, it gave up while its last test still failed, or it was asked for a change and only described one. These are counted. No model judges another.
- **Or it starts over.** With *Let it start over* switched on, the changes of the stuck attempt are taken back first. You still see the attempt, but no model gets it any more. The stronger one begins with your request and the files as they were. In The Handoff Tax this was the best way up: 79.2% solved, against 69.2% when every step came along.
- **Second look.** After a request that changed something, the stronger model compares the work with what you asked for, runs it and fixes what is wrong. This costs one round of the stronger model each time.
- **When a model is not available**, because a plan has run out, a machine is off or a service is overloaded, the first model on your list that works carries on. Without a list the work stops and says so. If only the connection was lost, the same model is asked again first, for about a minute. Half a reply is thrown away and never handed on.

## How much is loaded

The **Context** button under the message box has three levels. The conversation itself is always there in full.

| Level | What is loaded into the window before the model asks for it |
|---|---|
| Just the conversation | Nothing extra |
| Balanced | An outline of the project, git, and what other models were thinking |
| Aggressive (at the start) | The whole project as far as it fits, git, the readmes of installed packages, and earlier sessions in this folder |

On paid services the button shows what reading it all costs, before you send anything. There is also a ceiling, 100,000 tokens at first. Every part can be switched on and off by itself in the Context tab: pinned files (type `@`), documentation from the web, git, package readmes, earlier sessions, and a finished session of a strong model as an example for a weaker one.

More context is not always better. Weak models get lost in long windows, so try the outline before the full project, and measure.

## Extra help for weaker models

On by itself for models on your machines, abliterated ones, and hosted ones up to 35B. You can also set it to all models or off. All of it is mechanical:

| | What it does |
|---|---|
| Fewer tools, one worked example | Less to choose from, and the rhythm of the work shown once |
| Steady settings | Low randomness and no penalty for repeating words. Some models ship with chat settings that make them bad at copying code |
| A push to act | When it only describes a change, it is asked once to make it |
| A push to test | It has to run what it changed, and go through your request part by part. Reading the file back does not count |

And for every model:

- After an edit it sees the changed lines, and syntax errors with the line number.
- When an edit does not match, it sees the closest lines. When a search finds nothing, it sees lines with some of the words.
- "… rest of the code" is refused when it would replace real code.
- Tool calls that arrive as plain text are understood. Guesses written after them are ignored.
- Endless repetition is stopped, and an empty or cut-off reply is picked up again.
- In a long context, your request is repeated next to the newest result.
