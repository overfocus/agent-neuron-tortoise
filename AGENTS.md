# agent-neuron-tortoise

A gate in front of Tortoise's memory. Read [README.md](README.md) first.

- Run `npm run check` before you finish. It needs a `neuron-engine` with `mcp-neuron` (set `NEURON_ENGINE`). No model, no Tortoise.
- `npm run check:real` runs the same scenarios on a real Tortoise, at `TORTOISE_MCP_URL`. It leaves test claims there: use a
  throwaway one. Run it when `lib/tortoise.mjs` or the commit in `TORTOISE` changes, and correct `test/tortoise.mjs` by what it shows.
- Everything about Tortoise stays in `lib/tortoise.mjs`. The steps are in `lib/keeper.mjs`, which has no key and no state.
- **Tortoise says many failures politely**, as an answer with an `error` in it, and a claim that is not there as `{}`. Read every answer.
- **Say `draft` out loud**, and link nothing before the decision: a claim with no status is live, and a link can make a draft live.
- A change to a route changes the network file, `stage.mjs` and its test together.
- Use made-up data in tests and examples.
