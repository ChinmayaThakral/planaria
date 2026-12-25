Pick another model, and it goes on. It does not start over, and nobody writes a summary for it.

- Click the name of the model under the message box, or press `Cmd+Shift+M` (`Ctrl+Shift+M`).
- Type `/model` and a part of its name, such as `/model qwen`.
- `Cmd+Shift+K` (`Ctrl+Shift+K`) or `/model -` goes back to the one before, and forth again.

You can do this while a model is at work. A model on your machine or behind a key hands over at its next step. An agent such as Claude Code finishes the step it is in.

## What the next model gets

Every message, every step with its result, the files, the pictures, and what the model before was thinking. It gets them as if it had done the work itself. Nothing tells it that it is new.

Before you send anything, a line under the conversation says what goes along:

> **Claude Opus 5.6** goes on from here with everything, word for word: 78 messages and 103 steps, 88k tokens.

You can switch back at any time. That model then gets what happened meanwhile, too.

## When its window is smaller

A long conversation may not fit into a small model. It then gets as much as fits, word for word: first what you wrote, then the answers and the newest steps. Where something had no room, it reads which steps stood there and which files they changed. All of it is in a log, and the model can look up every word.

Nothing is deleted or rewritten. When a model with more room goes on, everything is back.

If you prefer a summary, choose it in **Settings**, under **When a conversation outgrows the model**.

## From a small model to a strong one

A [study of 58,000 runs](https://arxiv.org/abs/2608.24358) found that a strong model does better without every detour of a small one, while a small model needs every step of a strong one. So you can choose, in the **Context** tab, under **When a stronger model takes over from a weaker one**:

| | What the stronger model gets |
|---|---|
| **Every step** | The whole conversation. This is how it starts |
| **Results first** | Your messages, the answers, the changed files and the last results. Every step stays in the log |

## Let it happen by itself

Also in the **Context** tab, under **Several models on one job**:

| | |
|---|---|
| **A stronger model plans first** | It reads the project and writes the plan. Yours does the work |
| **When your model gets stuck** | A stronger one finishes the request. With your next message yours is back |
| **Let it start over** | The same, but the changes of the stuck attempt are taken back first |
| **Also let it look over finished work** | It compares the result with what you asked for and fixes what is wrong |
| **When a model is not available** | A plan has run out or a machine is off. The next model on your list goes on |

Stuck is counted: edits or tests that keep failing, the same step again and again. No model judges another. Whenever one of these steps in, a quiet line in the conversation says so.

## What does not go along

If a step read a file with passwords or keys, its result stays with the service you allowed it for. A model at another service reads that something is missing. For your own machines and all other steps this does not matter.

## What it costs

A model behind a key reads the whole conversation when it takes over, and you pay for that. The line says how many tokens it is. When you come back to a service later, it can reuse what it has read before, if it offers that.

[How all of this works, in detail](https://github.com/ChinmayaThakral/planaria/blob/main/docs/context.md).
