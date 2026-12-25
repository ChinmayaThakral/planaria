Everything is in **Settings** (`Cmd+,` or `Ctrl+,`). Type keys there and nowhere else, never into a conversation.

| You have | What to do |
|---|---|
| Ollama or LM Studio on this computer | The app finds it by itself. Or **Add a machine** |
| Ollama, LM Studio, vLLM or another OpenAI-compatible server somewhere else | **Add a machine**: a name and its address |
| ChatGPT Plus or Pro | **Sign in with ChatGPT**. This is OpenAI's own way for apps on your computer |
| Claude Pro or Max | Install [Claude Code](https://claude.com/claude-code), run `claude` once in a terminal and sign in there. Then press **Connect** in Settings |
| SuperGrok, Google AI, Copilot, Cursor, Kimi | The same way, through that company's own program |
| An account at OpenRouter | **Sign in with OpenRouter** under **Services**. You agree on their page, and there is nothing to copy |
| A key for OpenRouter, Venice or Abliteration | Paste it under **Services** |
| Another agent that speaks the [Agent Client Protocol](https://agentclientprotocol.com) | Enter its command, such as `goose acp` |

Plans cost nothing extra here. They count towards their usual limits. If **usage credits** are on in your Claude account, work beyond the limit is billed, so leave them off if it must not cost more.

Give every key a low spending limit at its service. Then a key that gets lost costs little.

## No model yet

Add Ollama, then press **Get a model** in Settings or at the end of the list of models. It suggests what fits the memory of that machine and downloads there. For models without refusals, read [the page about DeepSeek](https://github.com/ChinmayaThakral/planaria/blob/main/docs/deepseek.md) first.

The smallest DeepSeek we saw using its tools correctly has 8 billion parameters. The one with 1.5 billion never did.

## A machine in another place

Do not open Ollama or LM Studio to the internet: they have no password. Install [Tailscale](https://tailscale.com) on both computers instead. Each gets a private address that begins with 100 and works from anywhere. Let Ollama listen on it, and add that address here. [The exact steps for Mac, Linux and Windows](https://github.com/ChinmayaThakral/planaria/blob/main/docs/models.md#machines-in-other-places).

- **LM Studio:** switch on "Enable CORS" and "Serve on local network".
- **vLLM:** start it with `--allowed-origins '["http://localhost:8766", "http://localhost:8769"]'`. The first is the command, the second the app.

## The window of a model on Ollama

Ollama starts most models with a small window and forgets the beginning of a conversation without a word. Planaria asks for 32,768 tokens instead. In Settings, **Edit** next to the machine changes that number. More needs more memory there.

## When one is not available

In the **Context** tab you can tick models for the case that a plan has run out or a machine is off. The first one that works goes on, with everything that was said.
