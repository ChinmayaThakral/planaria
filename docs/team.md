# One goal, several models

A goal that stays until it is reached, another main model at any moment, and a team that works at the same time. All
three use the same one conversation, so nobody starts from nothing.

## A goal

Type `/goal` and what has to be true in the end:

```text
/goal All tests pass, and the shop can be used on a phone.
```

- **It belongs to the conversation, not to a model.** It stands above the message box, and every model has it in front of it: one on your own machine, one behind a key, or an agent such as Claude Code.
- **A model that stops halfway is asked to go on.** The work ends when it says "Goal reached:" and how it checked that, or "Goal blocked:" and what it needs from you. Your next message then goes on with the goal.
- **It gets past the end of a plan.** When one has run out, or a machine is off, the next model on your *not available* list goes on. If nobody is left, the work waits and tries again after 1, 2, 5 and 10 minutes, and then every 15 for about a day. A message from you or another model ends the wait at once.
- **Nothing runs forever.** After three rounds without a step it pauses, and before that the stronger model you chose for rescue gets a chance. It also pauses after 100 model calls, or 500 if everything runs on your own machines and plans. One click goes on.

`/goal off` drops it. While "Plan only" is on, the goal waits.

Whether a goal is reached is what the model says. Write one that can be checked, such as tests that pass, and look at the result.

## Another main model, at any moment

Pick another model while one is at work. You do not have to wait or stop anything.

- A model on your machine or behind a key hands over at its next step.
- An agent such as Claude Code would go on by itself for a long time. It finishes the step it is in, and the new model goes on from there, with everything the agent did and said. The other way round works too.
- A line says who finishes and who goes on. [What the next one gets](context.md) is every message, step, result and file, word for word.

## A team

Some call it a swarm. Click **Team** under the message box and tick up to six models of any kind: two on your machines, Claude Code and GPT, for example.

- **Your main model hands out parts** when they do not depend on each other. It decides that by itself, or you say so: "Let the team write the tests while you fix the bug." Agents such as Claude Code can lead a team as well, and be on one.
- **Everyone knows the whole conversation**, word for word, and on top of that its own part and what the others do. Subagents elsewhere usually begin with a few lines of instructions.
- **They work at the same time**, up to five at once. On one machine of yours they take turns, because two models would only slow each other down there.
- **Reports come back, not steps.** For each part your main model gets whether it is done, which files changed, and the answer word for word. Every step stays in a log it can look things up in, and in the card, where you can open it.
- **Your rules stay.** Whatever needs your OK asks for it in the card of that member. Stop ends the whole team, and the cross next to a name ends one part. If you go back to an earlier message, the files of the whole team go back too.
- **What you write meanwhile** reaches everyone at their next step. If you pick another main model meanwhile, that one gets the reports.
- **Nobody overwrites the other.** If a file was changed since a member read it, it has to read it again first. This holds for models. Agents write files by themselves, so give them files of their own.

### The same question for everyone

```text
/team Which of the two ways is better for this shop, and why?
```

Each of them answers for itself, with everything in view, and nothing can be changed meanwhile. Then your main model compares the answers, checks where they disagree, and goes on.

### What it costs

Each member reads the whole conversation. With keys you pay for that once per member, and the card shows what each one cost. On your own machines and plans it costs nothing extra, but a team reaches the limit of a plan sooner. If a member cannot go on, the others do, and the report says why.

### Limits

- A member takes up to 40 model calls for its part. It cannot hand out work itself or ask you questions: it decides, and says in its report what is open.
- With a team, the main model may take three times as many calls before it pauses.
- What held passwords or keys stays with the service you allowed it for, inside a team too.
- How much faster or better a team of real models is: not measured.
