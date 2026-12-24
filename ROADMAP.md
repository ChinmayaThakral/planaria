# Roadmap

What comes next, in this order. Nothing here has a date. Each point has an issue, and the discussion
happens there.

## Next

- **Numbers with real models.** The same bench on DeepSeek R1 14B and 32B, Qwen 3.8 27B, Opus and GPT:
  alone, rescued, and with a clean start, five runs each. Until then the README says `not measured`.
- **Forced tool calls.** Ollama and others can force a reply into a fixed shape. In a first try a very
  small DeepSeek went from no usable call to a valid one every time, but it often picked the wrong tool.
  Find out from which size on it helps.
- **Windows without WSL.**
- **Sessions in a folder**, for people who want to keep or sync them themselves.

## Later

- MCP servers for the built-in agent.
- A container around commands, for those who have Docker or Podman.
- A window on your phone, over your own network only.

## Not planned

- An account, a cloud version or telemetry.
- Tricks that use a plan in a way its maker does not allow.
- Summaries by a model as the default way to hand over.
