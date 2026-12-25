# Connecting your models

The first time, the app looks at what is on your computer already: Ollama, LM Studio, and coding agents such as
Claude Code or Codex. One click connects it. Everything else is in **Settings** (Cmd+, or Ctrl+,). Type keys there and
nowhere else.

| Where the model runs | What to do |
|---|---|
| OpenRouter | **Sign in with OpenRouter** under Services. You agree on their page, with nothing to copy, and can give the key a limit there. Or paste a key |
| Venice, Abliteration | Paste your key under Services |
| Ollama, LM Studio, vLLM, or any OpenAI-compatible server | **Add a machine**: a name and its address |
| A plan you already pay for | See below |

## Getting a model

No model on your machine yet? Add Ollama, then press **Get a model**, in Settings or at the end of the
list of models. It suggests what fits the memory of that machine, DeepSeek without refusals first, and
takes any other name from [ollama.com](https://ollama.com/search) or Hugging Face
(`hf.co/name/model:Q4_K_M`). Ollama does the download on its own machine, also when that is in another
country. [More about DeepSeek](deepseek.md).

## Plans you already pay for

These cost nothing extra. They count towards the limits of your plan.

| Plan | How it works here |
|---|---|
| ChatGPT Plus or Pro | **Sign in with ChatGPT** under Services. This is OpenAI's own way for apps on your computer. GPT then works like every other model here, with the same tools |
| Claude Pro or Max | Through your own **Claude Code**. Install it, sign in there, then press Connect in Settings |
| SuperGrok, X Premium | Through xAI's **Grok** program, the same way |
| Google AI, Copilot, Cursor, Kimi | Through their own programs, the same way |
| Any other agent | If it speaks the Agent Client Protocol, enter its command, such as `goose acp` |

For Claude: if "usage credits" are switched on in your Claude account, work beyond the plan's limit is billed. Leave them off if it must not cost anything extra.

Why the difference: OpenAI allows other apps to use a ChatGPT plan. Anthropic, xAI and Google do not let just any app sign in to theirs. What they do allow is that you use their own program, and that is what this app starts, unchanged, with the sign-in you made in your terminal. It never sees that sign-in.

Such a program brings tools of its own, so it reads and writes by itself. It still gets the whole conversation, still asks through the cards of this app, and everything it does is kept as ordinary steps that the next model sees. API keys in your terminal are hidden from it, so it cannot quietly bill per use.

Plans work in the app, and in the browser that the `planaria` command opened. Without their secret pass, any program on your computer could spend them.

**Quotio** is there too, as a kind of machine (its proxy usually runs on port 8317 and has a key of its own). You do not need it for any plan above. If you use it, connect only accounts whose provider allows it. Google suspends accounts that are used through such a proxy, and Anthropic does not permit it for Claude plans.

## Going on with work from your terminal, and back

- **Into the app:** folder button, then **Continue a session from another agent**. It shows the sessions of Claude Code, and of every connected agent that can list them, for this folder. The whole conversation is copied, and the original stays as it is.
- **Back to the terminal:** folder button, then **Go on in the terminal**. It copies the command that opens the same session in Claude Code, Codex, OpenCode, Qwen Code, Grok or Kimi. That session holds everything up to that agent's last turn here.

## Machines in other places

Install [Tailscale](https://tailscale.com) on each machine. It gives every one a private address (100.x.y.z) that works from anywhere and is encrypted on the way. Then let Ollama listen on that address:

```bash
# Mac: run this, then quit and reopen Ollama. Repeat it after a restart of the Mac.
launchctl setenv OLLAMA_HOST 100.x.y.z

# Linux: run this, add the two lines below, then: sudo systemctl restart ollama
sudo systemctl edit ollama
#   [Service]
#   Environment="OLLAMA_HOST=100.x.y.z"

# Windows: add a user environment variable OLLAMA_HOST with the address, then restart Ollama.
```

`OLLAMA_HOST=0.0.0.0` also works, but then everybody on the same Wi-Fi can use that machine without a password. Never forward the port on your router: Ollama and LM Studio have no login.

In LM Studio, switch on "Enable CORS" and "Serve on local network". For vLLM, start it with `--allowed-origins '["http://localhost:8766", "http://localhost:8769"]'`: the first is the page that the `planaria` command opens, the second is the app.

The [light version](web.md) is a page from the internet, so a machine has to let it in as well. [What that takes](web.md#your-own-machines).

**Window.** Ollama starts most models with a very small window and silently drops what does not fit. This app asks for 32,768 tokens instead. You can change that per machine: more needs more memory there.
