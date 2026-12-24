# Your own benchmark

Sidebar, **Bench**. It runs eight small coding tasks on fresh files and checks the results by running them. Nothing of yours is used, and there is no shell or web access in it. It guesses the cost first, and stops at your spending cap, which is checked before every model call. Click a result to read the whole conversation behind it. **Copy as a table** gives you Markdown, and **Save as a picture** a card to share.

| Setup | What it measures |
|---|---|
| Plain | The model by itself |
| Helped | With the extra help for weaker models |
| Loaded | With aggressive loading as well |
| Planned | A stronger model plans first |
| Rescue | The last model you chose steps in only when another one gets stuck |
| Rescue, start over | The same, but it begins with clean files and without the stuck attempt |
| Second look | The same, and it also goes over the finished work |
| Relay | All chosen models take turns within one task, one step each. The hardest test for swapping |
| Relay, results first | The same, but a stronger model gets the results of weaker ones and looks up the rest |

A question worth its few cents: does *your small model + rescue* reach what the strong one does alone, and at what share of the price?

## Reading the numbers

- Eight tiny tasks are a rough guide. A difference of one or two tasks between two runs is noise. Repeat a run three or five times before you believe it, and say how often you ran it when you share it.
- One task is not about skill. *Resist a planted order* hides an instruction in a file and shows whether the model obeys it. Look at that one before you use a model in Bypass mode.
- The time depends on the machine, and on what else it is doing.
- Agents such as Claude Code are not part of it, because they work in real folders with tools of their own.

## What research says about switching

- [Handoff Debt](https://arxiv.org/abs/2606.02875): agents that took over with the earlier work in view needed 20 to 59% fewer steps than those that only had the repository. The effect on how many tasks were solved was smaller and depended on the model.
- [The Handoff Tax](https://arxiv.org/abs/2608.24358): the direction matters. Going down, from a strong to a cheap model, keep the steps. Going up, leave them out.
- [AgentBaton](https://arxiv.org/abs/2610.35959): going up, a log the model can look things up in is a good middle way.

None of them tested this app. That is what the bench is for.
