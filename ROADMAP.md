# Roadmap

What comes next, in this order. Nothing here has a date. Each point has an issue, and the discussion
happens there.

## Next

- **[Numbers with real models](https://github.com/ChinmayaThakral/planaria/issues/2).** The same bench on
  DeepSeek R1 14B and 32B, Qwen 3.8 27B, Opus and GPT: alone, rescued, and with a clean start, five runs
  each. Until then the README says `not measured`.
- **[Forced tool calls](https://github.com/ChinmayaThakral/planaria/issues/3).** Ollama and others can force a
  reply into a fixed shape. In a first try a very small DeepSeek went from no usable call to a valid one every
  time, but it often picked the wrong tool. Find out from which size on it helps.
- **[Sessions in a folder](https://github.com/ChinmayaThakral/planaria/issues/5)**, for people who want to keep
  or sync them themselves.

## Later

- [MCP servers](https://github.com/ChinmayaThakral/planaria/issues/6) for the built-in agent.
- [A container around commands](https://github.com/ChinmayaThakral/planaria/issues/7), for those who have
  Docker or Podman.
- [A window on your phone](https://github.com/ChinmayaThakral/planaria/issues/8) into the work on your computer, over your own
  network only. The [light version](docs/web.md) runs on a phone already, but it cannot reach your folders.

## Not planned

- An account, telemetry, or a server that sees your conversations.
- Tricks that use a plan in a way its maker does not allow.
- Summaries by a model as the default way to hand over.
