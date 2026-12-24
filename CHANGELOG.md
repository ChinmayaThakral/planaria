# Changelog

All notable changes are listed here. Versions follow [Semantic Versioning](https://semver.org). Before
1.0, the way sessions are stored may still change; if it does, the release says so and brings old
sessions along.

## 0.1.0, 2026-12-24

The first public release.

- One conversation for every kind of model: API models, models on your own machines, and coding agents
  through the Agent Client Protocol. It is handed over word for word, in any order.
- A line that says what the next model gets, before anything is sent.
- Conversations of any length, kept in the browser and as a copy on disk that brings them back.
- DeepSeek R1 on Ollama gets its tools, although its template drops them. Three ways in which DeepSeek
  models write tool calls are understood.
- **Get a model**: downloads on your own Ollama machines, DeepSeek without refusals first.
- Several models on one job: planner, rescue, rescue from a clean start, second look, results first,
  and a list for when a plan has run out or a machine is off.
- Three levels of loading, from only the conversation to the whole project.
- A bench with hidden checks, a cost guess and a spending cap.
- ChatGPT plans through OpenAI's own sign-in, other plans through the makers' own programs.
- Sessions from Claude Code and other agents can be continued here, and the other way round.
