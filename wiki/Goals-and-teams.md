Everybody works on the same conversation: one model after the other, or several at the same time.

## A goal

Type `/goal` and what has to be true in the end:

```text
/goal All tests pass, and the shop can be used on a phone.
```

The goal stands above the message box. Every model has it in front of it, and works on until it is reached. If the model stops halfway, it is asked to go on. If you pick another model, that one goes on with the goal.

- **It ends** when the model says that the goal is reached and how it checked that, or that it is blocked and what it needs from you.
- **A plan runs out at night?** The next model on your *not available* list goes on. Without one, the work waits and tries again by itself.
- **It does not run forever.** It pauses after three rounds in which nothing happened, and after 100 model calls. If everything runs on your own machines and plans, that is 500. With a team it is three times as many. One click goes on.
- `/goal off` drops it.

Whether it is reached is what the model says. So write a goal that can be checked, and look at the result.

## A team

Click **Team** under the message box and tick up to six models of any kind: two on your machines, Claude Code and GPT, for example. Your main model hands out parts, and they work at the same time. You can also ask for it:

```text
Let the team write the tests while you fix the bug.
```

- **Everyone knows the whole conversation**, and on top of it the own part and what the others do.
- **You see each of them** in a card, with its steps. What needs your OK asks there. The cross next to a name ends one part, and Stop ends all of them.
- **Up to five work at once.** On one machine of yours they take turns, because two models would only slow each other down.
- **The main model gets reports**: what is done, which files changed, and the answer. Every step stays in a log it can look things up in.
- **Nobody overwrites the other.** If a file was changed since a model read it, it has to read it again first. Agents such as Claude Code write files by themselves, so give them files of their own.

Claude Code can lead a team of local models, and a local model can lead Claude Code.

## The same question for everyone

```text
/team Which of the two ways is better for this shop, and why?
```

Each of them answers for itself, and nothing can be changed meanwhile. Then your main model compares the answers and goes on.

## What it costs

Each member reads the whole conversation. With keys you pay for that once per member, and the card shows how much. On your own machines and plans it costs nothing extra, but a plan reaches its limit sooner.

[All rules and limits](https://github.com/ChinmayaThakral/planaria/blob/main/docs/team.md).
