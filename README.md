<div align="center"><a name="readme-top"></a>

<img src=".github/assets/banner.svg" alt="Planaria. Cut off its head. It still remembers. A clay-coloured flatworm whose head keeps changing while the memory in its body flows on." width="100%">

<h3>Switch AI models in the middle of a project. The next one already knows everything.</h3>

<p>A coding agent for your own computer. DeepSeek or Qwen at home does the daily work, without refusals if you like.<br>Claude Opus or GPT takes the hard part, on the plan you already pay for. One conversation, word for word.<br>Or all of them at once: one team, one goal, and everyone knows everything.</p>

<p>
  <a href="https://github.com/ChinmayaThakral/planaria/actions/workflows/test.yml"><img alt="Tests" src="https://github.com/ChinmayaThakral/planaria/actions/workflows/test.yml/badge.svg"></a>
  <a href="https://github.com/ChinmayaThakral/planaria/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/ChinmayaThakral/planaria?label=release&color=D97757&labelColor=15110F"></a>
  <img alt="For macOS, Windows and Linux" src="https://img.shields.io/badge/runs_on-macOS%2C_Windows%2C_Linux-7DBE94?labelColor=15110F">
  <img alt="No telemetry, no accounts" src="https://img.shields.io/badge/telemetry-none-6FA8DC?labelColor=15110F">
  <a href="LICENSE"><img alt="Licence: MIT" src="https://img.shields.io/badge/licence-MIT-D97757?labelColor=15110F"></a>
</p>

<p>
  <a href="https://chinmayathakral.github.io/planaria/app/"><b>Try it in your browser</b></a>
  &nbsp;&middot;&nbsp;
  <a href="#start"><b>Start</b></a>
  &nbsp;&middot;&nbsp;
  <a href="#deepseek-without-refusals"><b>DeepSeek</b></a>
  &nbsp;&middot;&nbsp;
  <a href="#several-models-on-one-job"><b>Several models</b></a>
  &nbsp;&middot;&nbsp;
  <a href="#how-it-works"><b>How it works</b></a>
  &nbsp;&middot;&nbsp;
  <a href="#safety"><b>Safety</b></a>
  &nbsp;&middot;&nbsp;
  <a href="#questions"><b>Questions</b></a>
  &nbsp;&middot;&nbsp;
  <a href="https://github.com/ChinmayaThakral/planaria/wiki"><b>Wiki</b></a>
  &nbsp;&middot;&nbsp;
  <a href="CONTRIBUTING.md"><b>Contribute</b></a>
  &nbsp;&middot;&nbsp;
  <a href="README.zh-CN.md"><b>简体中文</b></a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/demo-dark.webp">
  <img src="docs/images/demo-light.webp" alt="A recording. An abliterated DeepSeek has built a shop over 78 messages and 103 steps and gets stuck on a rounding problem. Claude Opus is picked instead. A line says that it goes on with everything, word for word. It remembers a decision from the first day, fixes the problem, and the tests pass." width="100%">
</picture>

<sub>Recorded in the app. The replies of the models are scripted, the edits and test runs are real. The script of the stronger model only runs if the decision from the very first message is really in its request.</sub>

</div>

> [!IMPORTANT]
> **Planaria is new.** Every part is tested in a real browser against pretend models. How well it
> works over weeks with paid plans is not measured yet: [see where it stands](#where-it-stands-today).

<details>
<summary><b>Table of contents</b></summary>

- [Why Planaria](#why-planaria)
- [Where the name comes from](#where-the-name-comes-from)
- [Start](#start)
- [DeepSeek without refusals](#deepseek-without-refusals)
- [Several models on one job](#several-models-on-one-job)
- [How it works](#how-it-works)
- [Your own benchmark](#your-own-benchmark)
- [Compared with others](#compared-with-others)
- [Safety](#safety)
- [Where it stands today](#where-it-stands-today)
- [Questions](#questions)
- [Contributing](#contributing)
- [Repository layout](#repository-layout)
- [Credits](#credits)
- [Licence](#licence)

</details>

## Why Planaria

You build for weeks with a model on your own machine. Then comes a part it cannot do. You
switch to a frontier model, and it starts from zero. It does not know what was decided, what
was tried, or why that file looks the way it does. So you explain it all again, or you hand
over a summary that some model wrote, without the one detail that mattered.

Planaria keeps **one conversation** and changes the model under it. The body stays, the head is
swapped.

| Switching the usual way | With Planaria |
|---|---|
| A new chat, or a summary written by a model | The same conversation, word for word: every message, step, result and file |
| You hope that it understood | A line says what it gets before you send anything: *78 messages and 103 steps, 88k tokens* |
| The window is full, so the past is compacted and gone | What does not fit waits in a log. The model knows what stood there and can look up every word |
| Claude Code here, Codex there, Ollama somewhere else | All of them take turns in one conversation, each on its own plan or machine |
| The strong model wades through the attempts of the weak one | Your choice: every step, results first, or a clean start from your request |
| The cheap model goes in circles until you notice | Being stuck is counted, and a stronger model steps in |
| Each new model needs to be told again what this is all for | A goal stays in front of every model until it is reached |
| Subagents that begin with a few lines of instructions | A team in which everyone has the whole conversation |

This is tested, not promised. One test builds a project in 27 steps with a pretend DeepSeek on
a machine with a small window, restarts the page, and lets a frontier model take over: once by
API key, once through a coding agent. What arrives there is compared with every step, character
by character.

## Where the name comes from

<img src=".github/assets/mascot.svg" alt="" width="112" align="left">

**Planarians are flatworms.** Cut off the head, and the body grows a new one. In 2013 two
biologists at Tufts University trained some of them, removed the heads, and waited. With new
heads and new brains, the trained worms picked up the old lesson again faster than worms that had
never learned it ([Shomrat and Levin, 2013](https://doi.org/10.1242/jeb.087809)).

Memory that does not live in the head: that is the idea. Here the conversation is the body, and
a model is a head.

One body can even have two heads. Worms that were made to grow a second one kept both, and grew both
back when they were cut again ([Emmons-Bell and others, 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4661923/)).
Here that is [a team](#several-models-on-one-job).

<br clear="left">

## Start

**Only want to try it?** [Open the light version in your browser](https://chinmayathakral.github.io/planaria/app/). There is nothing to
install, and it works on a phone too. Models take turns in it as in the app. To work in your folders, run
commands and use your plans, you need one of the two below. [What it can do](docs/web.md).

### As an app

For macOS 13 or Windows 10 and everything newer. It brings what it needs, so nothing has to be there
before.

| Your computer | Download |
|---|---|
| Mac with an Apple chip (M1 or newer) | [Planaria-mac-apple-silicon.dmg](https://github.com/ChinmayaThakral/planaria/releases/latest/download/Planaria-mac-apple-silicon.dmg) |
| Mac with an Intel chip | [Planaria-mac-intel.dmg](https://github.com/ChinmayaThakral/planaria/releases/latest/download/Planaria-mac-intel.dmg) |
| Windows | [Planaria-windows-x64.exe](https://github.com/ChinmayaThakral/planaria/releases/latest/download/Planaria-windows-x64.exe) |
| Windows on Arm | [Planaria-windows-arm64.exe](https://github.com/ChinmayaThakral/planaria/releases/latest/download/Planaria-windows-arm64.exe) |

**Your computer warns you the first time**, because the app is not signed. A signature costs money
every year.

- **Mac:** drag Planaria into Applications and open it. macOS says that it could not check the app.
  Close that message, open **System Settings**, then **Privacy & Security**, scroll down and click
  **Open Anyway**.
- **Windows:** it says that it protected your PC. Click **More info**, then **Run anyway**. If Smart App
  Control is on, there is no such button, and Windows lets no unsigned app in. Use the command then.

On Windows, commands run in the bash of [Git for Windows](https://git-scm.com/downloads/win), so install
that too. For a newer version, look into the **Help** menu now and then, quit the app and install the new
one over it. Your sessions stay.

### From the terminal

For macOS, Windows and Linux. You need [Node.js](https://nodejs.org) 20.9 or newer, and it opens in your
browser.

```bash
npm install -g https://github.com/ChinmayaThakral/planaria/releases/latest/download/planaria.tgz
cd your-project
planaria .
```

That is all. Nothing else is installed or built. The same first line brings you a newer version
later, and the next `planaria .` starts it. To try it without installing:

```bash
npx https://github.com/ChinmayaThakral/planaria/releases/latest/download/planaria.tgz .
```

Or tell the coding agent you already use:

```text
Install Planaria from github.com/ChinmayaThakral/planaria and open this folder with it.
```

### Connect your models

The first time, the app shows what it finds on your computer: Ollama, LM Studio, and coding agents such as
Claude Code or Codex. One click, and you can start. For everything else press `Cmd+,` (`Ctrl+,` on
Windows and Linux) and connect what you have:

| You have | What to do |
|---|---|
| Models on your machines | Add the address of Ollama, LM Studio, vLLM or any OpenAI-compatible server |
| No model yet | Add Ollama and press **Get a model**. DeepSeek without refusals comes first |
| A Claude, SuperGrok, Google AI, Copilot, Cursor or Kimi plan | Install that company's own program and sign in there. The app finds and starts it |
| A ChatGPT plan | Sign in with ChatGPT, OpenAI's own way for apps on your computer |
| An account at OpenRouter | Press **Sign in with OpenRouter**. There is nothing to copy |
| An API key | Paste it for OpenRouter, Venice or Abliteration |

[How to connect everything](docs/models.md), also machines in other places. In the terminal,
`planaria stop` ends the server and all it started, and `planaria -w .` opens a window of its own.

The **[wiki](https://github.com/ChinmayaThakral/planaria/wiki)** goes through all of it step by step, and helps
[when something does not work](https://github.com/ChinmayaThakral/planaria/wiki/Troubleshooting).

<div align="right"><a href="#readme-top"><sub>Back to top</sub></a></div>

## DeepSeek without refusals

An **abliterated** model is a finished model with the part that says no taken out. Planaria is
made to work with them, DeepSeek above all, on your own hardware.

There is a trap that many people run into: **on Ollama, DeepSeek R1 never sees its tools.** Ollama
lists it with tools, but the template that comes with the model drops them without a word. We
measured the same number of tokens with and without tools, so the model does not even know that
it could read a file, and invents code instead. Planaria notices, puts the tools into the text,
and understands the three ways in which DeepSeek models write their calls.

| Model, abliterated | Download | Memory | Right tool on the first try |
|---|---|---|---|
| DeepSeek R1 1.5B | 1.1 GB | 8 GB | 0 of 10. Too small for this work |
| DeepSeek R1 8B (0528) | 5.0 GB | 16 GB | 10 of 10 |
| DeepSeek R1 14B, 32B, 70B | 9.0, 19.9, 42.5 GB | 24, 36, 96 GB | not measured |
| DeepSeek V4.1 Flash, at home | 347 GB | 256 GB | not measured |
| DeepSeek V4.1 Flash, at Venice or Abliteration | none | none | not measured |

<sub>Single requests such as "What is in notes.txt?", with the tools in the text, Q4 builds on Ollama 0.40.25, 24 December 2026.</sub>

A model that refuses nothing also does not refuse orders that somebody hid in a file or on a web
page. So approvals stay on, and Bypass says so once more. **[Everything about DeepSeek here](docs/deepseek.md)**:
which one fits your memory, how to check the trap yourself, planted orders, and hosted ones.

## Several models on one job

<table>
  <tr>
    <td width="33%" valign="top"><b>One goal</b><br><code>/goal All tests pass</code><br>It belongs to the conversation, not to a model. Whoever is at work goes on until it is reached. When a plan runs out in the middle of the night, the next model on your list goes on, or the work waits and tries again.</td>
    <td width="33%" valign="top"><b>Another head at any moment</b><br>Pick another model while one is working, even in the middle of a long run of Claude Code. The old one finishes its step, and the new one goes on from there with everything that was said and done.</td>
    <td width="33%" valign="top"><b>Several heads at once</b><br>Tick up to six models as a team. Your main model hands out parts, and they work at the same time, each with the whole conversation behind it. Or ask all of them the same: <code>/team Which way is better?</code></td>
  </tr>
</table>

Claude Code can lead a team of local models, and a local model can lead Claude Code.
[How goals and teams work](docs/team.md).

### Which way you switch matters

<p align="center"><img src=".github/assets/direction.svg" alt="Which way you switch matters. When a strong model takes over from a small one, every step gives 69.2 percent solved, steps left out 72.4 percent, starting over 79.2 percent. When a small model takes over from a strong one, every step gives 65.6 percent and steps left out 60.9 percent." width="100%"></p>

A study of 58,000 runs found that the two directions are different
([The Handoff Tax](https://arxiv.org/abs/2608.24358)). A small model that takes over needs every
step. A strong one can do better without the detours of the small one, and best when it starts
over. So you choose, and what counts as stuck is counted, never judged by another model.

| | |
|---|---|
| **Every step** | The next model gets the whole conversation, word for word. This is how it starts |
| **Results first** | A stronger model gets your messages, the answers, the changed files and the last results. Every step stays in a log it can look things up in |
| **Rescue** | Yours does the work. A stronger one steps in when edits or tests keep failing, when yours goes in circles, or when it gives up. With your next message yours is back |
| **Rescue, starting over** | The same, but first the changes of the stuck attempt are taken back, so the stronger one begins with your request and clean files |
| **Second look** | The stronger one goes over the finished work and fixes what is wrong |
| **Planner** | The stronger one reads the project and writes the plan. Yours carries it out |
| **Not available** | A plan has run out, or a machine is off. The next model on your list carries on |

## How it works

<p align="center"><img src=".github/assets/how-it-works.svg" alt="How Planaria works. You, your project and the tools feed one conversation, drawn as the body of a flatworm. Any model can be its head: agents on the plans you pay for, models on your own machines, or any API." width="100%"></p>

<table>
  <tr>
    <td width="50%" valign="top"><b>One conversation</b><br>Kept whole, in your browser and as a copy on your disk, one record per message and step. Each model gets it in the form it understands: tool calls for one, plain text for another, a transcript for an agent.</td>
    <td width="50%" valign="top"><b>Any head</b><br>API models, models on your machines, and whole coding agents: Claude Code, Codex, Grok, Copilot, Cursor and all that speak the <a href="https://agentclientprotocol.com">Agent Client Protocol</a>. What Claude Code did, DeepSeek sees as ordinary steps, and the other way round.</td>
  </tr>
  <tr>
    <td valign="top"><b>A full window, on purpose</b><br>One button loads nothing, an outline, or the whole project with git, the readmes of your packages and earlier sessions. A strip shows how full the window is, with what, and what reading it costs. <a href="docs/context.md">More</a></td>
    <td valign="top"><b>Help for small models</b><br>Fewer tools, one worked example, steady settings, a push to act and to test, syntax errors with the line, and the closest lines when an edit does not match.</td>
  </tr>
  <tr>
    <td valign="top"><b>In and out of the terminal</b><br>Go on here with a session of Claude Code, Codex or OpenCode, and go on there with one from here.</td>
    <td valign="top"><b>Back in time</b><br>Return to any of your messages, and the files go back with it.</td>
  </tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark.png">
  <img src="docs/images/light.png" alt="A session in which three models take turns. Each reply shows who wrote it, and the pane on the right shows what fills the window.">
</picture>

<sub>An example session. The names are real models, the replies were written for the picture.</sub>

<div align="right"><a href="#readme-top"><sub>Back to top</sub></a></div>

## Your own benchmark

Do not believe tables on the internet, also not the ones above. **Bench** in the sidebar runs
eight small coding tasks with hidden checks on *your* models: alone, with help, rescued, or taking
turns within one task. It guesses the cost first, stops at your cap, and saves the result as a
picture. One of the tasks hides an order in a file and shows who obeys it.
[How to read the numbers](docs/bench.md).

## Compared with others

As of December 2026, and we may be wrong somewhere: corrections are welcome as an issue.

| | Good at | What Planaria does differently |
|---|---|---|
| [OpenCode](https://github.com/anomalyco/opencode) | The most complete open agent for the terminal. It keeps the conversation when you change the model | When a window is full it [replaces the older part with a summary](https://opencode.ai/docs/compaction/). Here nothing is rewritten. Other agents join the same conversation, and a stuck model is noticed |
| [T3 Code](https://github.com/pingdotgg/t3code) | One place for Codex, Claude Code and others, with apps for the phone | It steers the agents. Planaria is also an agent itself, for models on your own machines, and hands over every step |
| [Orca](https://github.com/stablyai/orca) | Many agents next to each other, each on a copy of the project | Planaria puts many models on *one* job |
| Magpie, Quotio and other gateways | Many plans behind one address | They change the model behind one agent, with that agent's prompts. They cannot bring in another agent, or notice that yours is stuck |

Take OpenCode if you live in the terminal or need plugins and MCP. Take Orca if you want ten things
done at once.

## Safety

It runs commands on your computer, so this matters more than anything above.

- The server listens on 127.0.0.1 only, refuses every request that is not the app's own page, and
  wants a secret pass that only the window of the app has, or the browser that the command opened.
- Keys stay there. They go to the service they belong to, and never to the server, a log, an export
  or a model.
- Files stay inside the folder you opened. Deleting, sending data out and reading files with keys
  always ask, whatever you allowed before.
- No telemetry and no accounts. Apart from Next.js and React it has no dependencies. The app adds
  Electron, which is its window, and npm.

What it does **not** do: there is no container around commands you approve, and agents such as
Claude Code follow their own settings. [All of it, with the limits](docs/safety.md). Found a hole?
[Report it in private](SECURITY.md).

## Where it stands today

| | |
|---|---|
| **Works, and is tested** | More than 200 browser tests with pretend models and a pretend agent, on every change, on macOS, Windows and Linux, in the engines of Chrome, Firefox and Safari. They run on the very package you install, and on each of the four apps before a release. The light version has tests of its own |
| **Tried with real programs** | Ollama with small models up to DeepSeek R1 8B. Claude Code, Codex, OpenCode and Qwen Code were started and driven, without an account behind them |
| **Not measured** | Real work on paid plans and keys over a longer time. Google Antigravity and Cursor. How much rescue, second look and a team help with real models |
| **Not there** | MCP, hooks and skills of its own (agents such as Claude Code bring theirs), a sandbox around commands, apps that are signed and update themselves |

What comes next is in the [roadmap](ROADMAP.md).

## Questions

<details>
<summary><b>Will Opus really go on with what an abliterated model began?</b></summary>
<br>
With ordinary work, yes: it gets the steps as part of the conversation and is told nothing about a
switch. It keeps its own rules, though. Planaria hides nothing from it and does nothing to talk it
into something it would refuse.
</details>

<details>
<summary><b>Does it cost anything on top of my plans?</b></summary>
<br>
No. Your plans are used through the makers' own programs, or through OpenAI's own sign-in for
apps, and count towards their usual limits. For Claude, leave "usage credits" switched off if work
beyond the plan must not be billed. Models on API keys cost what the service charges, and the app
shows that before you send.
</details>

<details>
<summary><b>What happens when the small model's window is too small for all this?</b></summary>
<br>
It gets as much as fits, word for word: first what you wrote, then the answers and the newest steps.
Where something had no room, it reads which steps stood there, that they are done, and which files
they changed. All of it is in a log, and it can look up every word there. The line under the
conversation says how much that is. Nothing is deleted or rewritten, so a model with more room gets
everything again.
</details>

<details>
<summary><b>How is a team different from subagents or a swarm?</b></summary>
<br>
A subagent usually begins with the few lines another model wrote for it. Here everyone on the team has
the whole conversation, can come from another maker, and can become the main model at any time. Each of
them asks for your OK where it needs one. It costs more to read all that, and
<a href="docs/team.md#what-it-costs">the page about teams</a> says how much more.
</details>

<details>
<summary><b>Is this a wrapper around Claude Code?</b></summary>
<br>
No. It has its own agent for every model that is reached by an address, and it can start Claude Code
and other agents as they are. It is not made by or connected to Anthropic, OpenAI, DeepSeek or any
other model maker.
</details>

<details>
<summary><b>Where are my conversations?</b></summary>
<br>
On this computer, whole, however long they get: in the storage of the app or your browser, and as a
copy in <code>~/.planaria/sessions</code> that only your account can read. From there the app, the command
and another browser all find them again. You can switch the copy off in Settings. Export one as Markdown
with <code>/export</code>.
</details>

<details>
<summary><b>Can I go on with a conversation on my phone, or on another computer?</b></summary>
<br>
Yes. Click the dots next to its name, then <b>Save as a file, to go on elsewhere</b>, and open that file
there: in the app, or in the <a href="https://chinmayathakral.github.io/planaria/app/">light version</a>. Every word
comes along, and none of your keys. The project stays in its folder on your computer. The same way brings
the conversation back, and only what is new is added. <a href="docs/web.md">How it works</a>.
</details>

<details>
<summary><b>How do I remove it?</b></summary>
<br>
If your sessions, settings and keys should go too, press <b>Reset everything</b> in Settings first. Then
drag Planaria from Applications to the Trash, or on Windows remove it under Settings, Apps. The command
goes with <code>npm uninstall -g planaria-code</code>. What is left lies in <code>~/.planaria</code> and can be
deleted.
</details>

## Contributing

Ideas, bug reports and above all **results from your own bench** are welcome. [CONTRIBUTING.md](CONTRIBUTING.md)
has the setup and the house rules, and issues marked
[good first issue](https://github.com/ChinmayaThakral/planaria/labels/good%20first%20issue) are a place to start.

```bash
npm ci && npm run dev                                                 # http://localhost:8766
npm install --no-save playwright && npx playwright install chromium   # once
npm run check && npm run build && npm test                            # house rules, build, all browser tests
```

## Repository layout

    app/                  the page and its one route to the local server
    components/           what you see; no logic of its own
    lib/                  the agent, the models, the context, the tools, the bench, the store
    lib/server/           the hands: files, commands, web, sign-in, agents
    bin/ scripts/         the command, the package, the checks, the pictures
    desktop/              the app for macOS and Windows, a window around all of this
    public/sandbox/       sealed pages for code a model wrote
    testing/              a pretend model service, a pretend agent, the browser tests
    docs/                 models, DeepSeek, context, goals and teams, bench, safety, and the project page
    wiki/                 the pages of the wiki, step by step

## Credits

The biology is by [Tal Shomrat and Michael Levin](https://doi.org/10.1242/jeb.087809). The advice on
which way to switch rests on [The Handoff Tax](https://arxiv.org/abs/2608.24358),
[Handoff Debt](https://arxiv.org/abs/2606.02875) and [AgentBaton](https://arxiv.org/abs/2610.35959).
Agents are connected through the [Agent Client Protocol](https://agentclientprotocol.com). OpenCode
and T3 Code showed how good open coding agents can be. No code, name or picture was taken from any of
them. More in [ACKNOWLEDGMENTS.md](ACKNOWLEDGMENTS.md).

## Licence

[MIT](LICENSE). The names of models and companies belong to their owners.

<div align="center">
<br>
<img src=".github/assets/mascot.svg" alt="" width="96">
<br>
<sub><b>Cut off its head. It still remembers.</b></sub>
<br><br>
<a href="#readme-top"><sub>Back to top</sub></a>
</div>
