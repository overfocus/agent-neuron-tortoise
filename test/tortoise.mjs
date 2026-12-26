// A Tortoise for the tests: a small MCP server that answers the gate's calls in the shapes the real one was seen to
// use (its commit is in TORTOISE). `calls` is every tool call that reached it, in order.
import http from 'node:http';

const words = (s) => new Set(s.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);

/** `meanwhile` is a claim somebody else adds between the vote and the decision; `breaks` a tool that fails, politely. */
export async function tortoise({ meanwhile, breaks, key = 'k-test' } = {}) {
  const points = new Map();
  const calls = [];
  const links = [];
  let n = 0;
  const add = (content, status) => {
    const p = { id: `p-${++n}`, content, pointKind: 'statement', status };
    points.set(p.id, p);
    return p;
  };
  const tools = {
    tortoise_register_source: ({ url }) => ({ id: `src-${url}`, url }),
    tortoise_create_entity({ name, props }) {
      const had = [...points.values()].find((p) => p.content === name);
      return { node: had ?? Object.assign(add(name, props.status ?? 'live'), { quote: props.quote, extractedFrom: props.extractedFrom }), identity: { outcome: had ? 'merged' : 'minted' } };
    },
    tortoise_get_entity: ({ id }) => points.get(id) ?? {},
    tortoise_search_knowledge({ query, limit }) {
      if (meanwhile && calls.filter((c) => c.name === 'tortoise_search_knowledge').length === 2) add(meanwhile, 'live');
      const q = words(query);
      const hits = [...points.values()].filter((p) => ['live', 'draft'].includes(p.status) && [...words(p.content)].some((w) => q.has(w)));
      return { result: hits.slice(0, limit).map(({ id, content, status }) => ({ id, content, status })) };
    },
    tortoise_update_knowledge({ id, props, invalid_at }) {
      return Object.assign(points.get(id), invalid_at ? { status: 'retracted', validTo: invalid_at } : props);
    },
    tortoise_link_entities({ relation, from_id, target_ids }) {
      links.push([relation, from_id, ...target_ids]);
      return { id: `op-${links.length}`, op_type: relation, status: 'live' };
    },
    tortoise_supersede_knowledge({ old_id, new_id }) {
      Object.assign(points.get(old_id), { status: 'superseded', outdated: true });
      return { invalidated: true, id: old_id, corrected_by: new_id };
    },
  };
  const answer = ({ method, params }) => {
    if (method === 'initialize') return { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'tortoise', version: '0' } };
    if (method === 'tools/list') return { tools: Object.keys(tools).map((name) => ({ name })) };
    calls.push({ name: params.name, args: params.arguments });
    const r = params.name === breaks ? { error: 'the graph is busy' } : tools[params.name](params.arguments);
    return { content: [{ type: 'text', text: JSON.stringify(r) }], structuredContent: r };
  };
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const d of req) raw += d;
    if (req.headers.authorization !== `Bearer ${key}`) return res.writeHead(401).end();
    const m = raw ? JSON.parse(raw) : {};
    if (m.id === undefined) return res.writeHead(202).end();
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: m.id, result: answer(m) })}\n\n`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    calls,
    links,
    points,
    env: { ...process.env, TORTOISE_MCP_URL: `http://127.0.0.1:${server.address().port}/mcp/`, TORTOISE_API_KEY: key },
    trusts: (content) => add(content, 'live').id,
    status: (id) => points.get(id)?.status,
    gone: () => server.close(),
  };
}
