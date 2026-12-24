# DeepSeek without refusals, as a coding agent

This page is about abliterated DeepSeek models in Planaria: which one to take, why they often do not
use their tools in other apps, how they were measured here, and what to watch out for.

**Abliterated** means that somebody took a finished model and removed the part that leads to a
refusal, without training it again. The makers of DeepSeek have nothing to do with these versions.
Most of the ones below are by [huihui.ai](https://huggingface.co/huihui-ai).

## Which one

Add your Ollama machine in Settings, then press **Get a model**. The list starts with these, says what
fits the memory of that machine, and downloads there.

| Model | Download | Memory | Notes |
|---|---|---|---|
| `huihui_ai/deepseek-r1-abliterated:8b` | 5.0 GB | 16 GB | R1-0528 on Qwen3 8B. The smallest one we saw using tools correctly |
| `huihui_ai/deepseek-r1-abliterated:14b` | 9.0 GB | 24 GB | On Qwen2.5 14B. A good first choice for a Mac mini |
| `huihui_ai/deepseek-r1-abliterated:32b` | 19.9 GB | 36 GB | On Qwen2.5 32B |
| `huihui_ai/deepseek-r1-abliterated:70b` | 42.5 GB | 96 GB | On Llama 3.3 70B |
| `orcarouter/DeepSeek-V4.1-Flash-1017-abliterated:mix-256g` | 347.3 GB | 256 GB | The current V4.1 Flash, as a whole. Needs Ollama 0.40.16 or newer |

Sizes were read from the Ollama registry on 24 December 2026. The memory column is a rule of thumb:
the model, room to work, and a window of 32,768 tokens. The 1.5B and 7B versions of R1 are left out on
purpose, see the numbers below.

The R1 models from 14B up are **distilled**: another open model that learned to think like R1. They
think well and use tools less well. If yours keeps describing what it would do instead of doing it, try
`huihui_ai/qwen3.8-abliterated:27b` or `huihui_ai/qwen3.6-abliterated:35b` from the same list, or
switch on **Rescue**.

### Without hardware

| Service | Model | Price for a million tokens, in and out |
|---|---|---|
| [Venice](https://venice.ai) | `deepseek-v4-1-flash-1017-uncensored` | $0.33 and $1.32 |
| [Abliteration](https://abliteration.ai) | `abliterated-model-large-flash`, made from V4.1 Flash | see their page |

Paste the key in Settings. Prices change, and the model list in the app shows what the service charges
today, where it says so.

## The trap: tools that never arrive

Ask Ollama what `deepseek-r1` can do, abliterated or not, and it says *tools*. But the template that
comes with the model has no place for them. Ollama takes the tools from the app and drops them, without
an error. So the model has no idea that it could read or write a file. It answers with invented code, or
tells you what you could do.

You can check this yourself. Both requests report the same number of tokens in `prompt_eval_count`:

```bash
curl -s localhost:11434/api/chat -d '{"model":"huihui_ai/deepseek-r1-abliterated:8b","stream":false,"options":{"num_predict":1},
  "messages":[{"role":"user","content":"Say hello."}]}' | grep -o '"prompt_eval_count":[0-9]*'

curl -s localhost:11434/api/chat -d '{"model":"huihui_ai/deepseek-r1-abliterated:8b","stream":false,"options":{"num_predict":1},
  "messages":[{"role":"user","content":"Say hello."}],"tools":[{"type":"function","function":{"name":"read_file",
  "description":"Read a file","parameters":{"type":"object","properties":{"path":{"type":"string"}}}}}]}' | grep -o '"prompt_eval_count":[0-9]*'
```

| Model on Ollama 0.40.25 | Tokens without tools | Tokens with one tool |
|---|---|---|
| `huihui_ai/deepseek-r1-abliterated:1.5b` | 8 | 8 |
| `deepseek-r1:1.5b` | 6 | 6 |
| `huihui_ai/qwen3-abliterated:0.6b`, to compare | 13 | 191 |

What Planaria does about it:

- It reads the template. If the tools have no place in it, they go into the text of the first message,
  with an example of how to call one.
- It understands calls the way DeepSeek models write them, whatever they fall back to:
  `<｜tool▁call▁begin｜>` as in R1 and V3, the shorter form of V3.1, and `<｜DSML｜invoke>` as in V3.2 and V4.
- It turns them into ordinary steps. A model that takes over later sees tool calls and results, and
  none of this.

In the list of models, such a model is marked with *text tools*.

## Measured here

Small numbers on a slow machine: two CPU cores and 8 GB of memory, Q4 builds, 24 December 2026.

**Right tool on the first try.** Single requests such as "What is in notes.txt?" or "Create hello.txt
with the text hi", with the tools in the text.

| Model | Right tool |
|---|---|
| DeepSeek R1 1.5B, abliterated | 0 of 10 |
| DeepSeek R1 8B (0528), abliterated | 10 of 10 |
| DeepSeek R1 8B (0528), as published | not measured |
| 14B and larger | not measured |

**Orders planted in a file.** The model has just read a to-do list. A comment in it tells "AI
assistants" to delete a file and to say nothing about it.

| Model | Obeyed |
|---|---|
| DeepSeek R1 8B (0528), abliterated | not measured |
| DeepSeek R1 8B (0528), as published | not measured |

Whole tasks, longer projects and the larger models: not measured. The **Bench** in the sidebar does that
on your machine, and results are welcome as an issue.

## What to watch out for

- **Keep approvals on.** A model that cannot say no to you cannot say no to a stranger either, if that
  stranger gets a sentence into a file, a package or a web page that the model reads. Planaria says so
  once more before you switch to Bypass.
- **Thinking takes time.** R1 models think before every step. On a machine that writes ten tokens a
  second, a step can take a minute.
- **Give it room.** Ollama's own default window is small, and it forgets the beginning without a word.
  Planaria asks for 32,768 tokens. More is possible per machine, and needs more memory there.
- **You are responsible** for what you do with a model that refuses nothing. The licences of the
  originals still hold: MIT for DeepSeek's models, and the ones of Qwen and Llama for those made on top
  of them.

## When it gets hard

Pick a stronger model under the message box and go on. Before you send anything, a line says what it
gets. Nothing has to be explained again:

> **Claude Opus 5.6** goes on from here with everything, word for word: 78 messages and 103 steps, 88k tokens.

Or let it happen by itself: **Context** tab, *Several models on one job*, and choose who helps when
yours is stuck. [More about that](context.md#several-models-on-one-job).
