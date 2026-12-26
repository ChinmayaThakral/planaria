import { readEvent, toResponses, toolsFor } from './responses.js';
import { WEB, pictureNote } from './text.js';

// Talking to model servers: read an address, list models, stream one reply.
// Nothing is stored here. The conversation arrives in one neutral shape, so any model can continue
// what another one started:  { role, text, images?, calls?: [{ id, name, args }], id?, name?,
// own? (what only its author may get back), foreign? (another model wrote it), thought?, reminder?, tail? }

export const KINDS = {
  ollama: { label: 'Ollama', port: 11434, hint: 'mac-mini or 100.101.102.103' },
  lmstudio: { label: 'LM Studio', port: 1234, hint: 'localhost or gaming-pc' },
  quotio: { label: 'Quotio', port: 8317, hint: 'localhost' },
  openai: { label: 'Other', port: null, hint: 'https://api.example.com/v1' },
};

// `chatgpt` is your ChatGPT plan. It has no key: you sign in, and the local server holds the sign-in.
export const BUILTIN = [
  { id: 'chatgpt', kind: 'chatgpt', name: 'ChatGPT plan', baseUrl: 'https://api.openai.com/v1', builtin: true },
  { id: 'openrouter', kind: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', builtin: true },
  { id: 'abliteration', kind: 'openai', name: 'Abliteration', baseUrl: 'https://api.abliteration.ai/v1', builtin: true },
  { id: 'venice', kind: 'openai', name: 'Venice', baseUrl: 'https://api.venice.ai/api/v1', builtin: true },
];

// ---------- addresses ----------

// This computer, the home or office network, and Tailscale (100.64/10 and *.ts.net, which it encrypts).
export function isNearHost(hostname) {
  const h = String(hostname).toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (h === '::1' || /^(fc|fd|fe[89ab])[0-9a-f]*:/.test(h)) return true;
  const ip = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(h);
  if (ip) {
    const [a, b] = [Number(ip[1]), Number(ip[2])];
    return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254);
  }
  if (h.includes(':')) return false;
  return !h.includes('.') || /\.(localhost|local|lan|internal|home\.arpa|ts\.net)$/.test(h);
}

// Accepts what people actually type ("mac-mini", "100.101.102.103", a full URL) and returns { url } or { error }.
export function readAddress(raw, kind) {
  const text = String(raw || '').trim();
  if (!text) return { error: 'Type the address of the machine.' };
  const bare = !/^[a-z][a-z0-9+.-]*:\/\//i.test(text);
  let url;
  try { url = new URL(bare ? `http://${text}` : text); } catch { return { error: 'That is not a valid address.' }; }
  if (!/^https?:$/.test(url.protocol)) return { error: 'The address has to start with http:// or https://.' };
  if (url.username || url.password) return { error: 'Put the key in the key box, not in the address.' };
  if (url.hostname === '0.0.0.0') url.hostname = 'localhost';
  const near = isNearHost(url.hostname);
  if (bare && !near) url.protocol = 'https:';
  if (url.protocol === 'http:' && !near) return { error: 'That would send your code and key unencrypted over the internet. Use an https address, or reach the machine through Tailscale.' };
  const port = KINDS[kind]?.port;
  if (port && !url.port && url.protocol === 'http:') url.port = String(port);
  let path = url.pathname.replace(/\/+$/, '').replace(/\/(chat\/completions|models)$/, '');
  if (!path || kind === 'ollama') path = '/v1';
  return { url: url.origin + path };
}

// Runs on a machine of your own, so nothing leaves and nothing costs. A plan, or a proxy such as Quotio, may have a
// local address, but the model behind it is hosted.
export const isNear = (p) => !['chatgpt', 'quotio', 'agent'].includes(p.kind) && isNearHost(new URL(p.baseUrl).hostname);
// Costs nothing extra: your own machines, and plans you already pay for.
export const isIncluded = (p) => isNear(p) || ['chatgpt', 'quotio', 'agent'].includes(p.kind);
export const needsKey = (p) => (p.kind === 'agent' ? false : p.kind === 'chatgpt' ? !p.signedIn : !p.key && !isNearHost(new URL(p.baseUrl).hostname));
const originOf = (p) => new URL(p.baseUrl).origin;

// ---------- errors ----------

export class ModelError extends Error {
  constructor(message, kind = 'other', { status, wait, passes } = {}) { super(message); Object.assign(this, { kind, status, wait, passes }); }
}

// Some services repeat the key in their error text. It never reaches the screen or the saved session.
export const scrub = (text, key) => {
  const s = String(text ?? '');
  return (key && key.length > 5 ? s.split(key).join('••••') : s).replace(/\b(sk|pk|ak|gsk|xai|hf)[-_][A-Za-z0-9_-]{12,}/g, '••••');
};

function errorText(raw) {
  try {
    const data = JSON.parse(raw);
    const e = data.error ?? data;
    const text = typeof e === 'string' ? e : e.message || data.message || data.detail || raw;
    const more = e?.metadata?.raw;
    return typeof text === 'string' ? (more && typeof more === 'string' && !text.includes(more) ? `${text} (${more})` : text) : JSON.stringify(text);
  } catch { return /^\s*</.test(raw) ? '' : raw; }
}

// No money or allowance left. The key is fine then, and another model can go on. Every service says it in its own way and
// with a status of its own. OpenRouter also names the limit that a request met (openrouter.ai/docs, "Limits").
const EMPTY = /insufficient[ _](quota|credits?|balance|funds)|credit balance is too low|(key|budget|spending|credit) limit (is |was |has been )?(exceeded|reached)/i;
const BLOCKED = /"(flagged_input|patterns)"\s*:|\brequest blocked\b|\bflagged\b/i;

export function toError(status, raw, p, wait) {
  const text = scrub(errorText(raw), p.key).replace(/\s+/g, ' ').trim().slice(0, 500);
  const says = text ? ` It says: ${text}` : '';
  const at = { status, wait };
  if (/context[ _]?(length|window|size)|maximum context|too many (input )?tokens|(prompt|input|request).{0,30}(too long|too large)|exceed.{0,40}(context|tokens)|n_ctx/i.test(text)) return new ModelError(`The conversation is too long for this model.${says}`, 'window', at);
  if (/not support (tools|tool|function)|tool.{0,40}(not supported|unsupported|not enabled)|enable-auto-tool-choice|support tool use/i.test(text)) return new ModelError(text, 'no-tools', at);
  if (/not support thinking|(reasoning|thinking).{0,40}(not supported|unsupported|unrecognized|unknown)|(unsupported|unrecognized|unknown).{0,40}reasoning|(reasoning|thinking).{0,60}(mandatory|cannot be (disabled|turned off))/i.test(text)) return new ModelError(text, 'no-effort', at);
  if (/reasoning_content|reasoning.{0,80}(passed back|sent back|is missing|are missing)/i.test(text)) return new ModelError(`${p.name} refused the request (${status}).${says}`, 'wants-thinking', at);
  if (/subscription_sharing_usage|usage_limit|usage limit/i.test(raw)) return new ModelError(`Your ${p.name} has no allowance left for this app right now.${says} Pick another model and press Try again. It carries on from here.`, 'credit', at);
  const limit = /"limit_source"\s*:\s*"openrouter_(\w+)"/.exec(raw)?.[1] || '';
  // What several requests at once may cost is held back from the credit. That is not empty, it is full for a moment.
  if (status === 402 && (wait || limit === 'in_flight_budget')) return new ModelError(`${p.name} takes no more requests until the ones before are paid.${says}`, 'rate', { ...at, passes: true });
  if (status === 403 && (/^(key_limit|\w+_budget)$/.test(limit) || EMPTY.test(raw))) return new ModelError(`The spending limit of your ${p.name} key is used up.${says} Raise it there, or pick another model and press Try again. It carries on from here.`, 'credit', at);
  if ([400, 402, 429].includes(status) && EMPTY.test(raw)) return new ModelError(`${p.name} says the account is out of credit.${says}`, 'credit', at);
  if (status === 403 && BLOCKED.test(raw)) return new ModelError(`${p.name} blocked this request.${says}`, 'other', at);
  if (status === 401 || status === 403) return new ModelError(p.kind === 'chatgpt' ? `OpenAI did not accept the sign-in.${says}` : `${p.name} did not accept the key.${says}`, 'key', at);
  if (status === 402) return new ModelError(`${p.name} says the account is out of credit.${says}`, 'credit', at);
  if (status === 404 && /data policy|data_collection|privacy/i.test(text)) return new ModelError(`No host for this model meets your privacy setting. You can change that setting for OpenRouter in Settings.${says}`, 'policy', at);
  if (status === 404) return new ModelError(`${p.name} does not have this model.${says}`, 'missing', at);
  if (status === 429) return new ModelError(`${p.name} is limiting requests right now${wait > LONG ? `, for about ${wait > 5400 ? `${Math.round(wait / 3600)} hours` : `${Math.round(wait / 60)} minutes`}` : ''}.${says}`, 'rate', at);
  if (status >= 500) return new ModelError(`${p.name} had a problem (${status}).${says}`, 'busy', at);
  return new ModelError(`${p.name} refused the request (${status}).${says}`, status === 400 || status === 422 ? 'refused' : 'other', at);
}

// A page from the internet opens machines of your own only by the rules of its browser. Safari wants https from all of them,
// and so does every browser on an iPhone. Chrome and Firefox ask you, once, also for https. And without https, Chrome has to
// be told that a name such as mac-mini belongs to your own network, or it does not even ask.
const onThisDevice = (hostname) => /^(localhost|127\.[\d.]+|\[::1\])$|\.localhost$/.test(hostname);
const upToBrowser = (url) => WEB && location.protocol === 'https:' && isNearHost(url.hostname);
const mayOpen = (url) => navigator.permissions?.query({ name: onThisDevice(url.hostname) ? 'loopback-network' : 'local-network' }).then((x) => x.state, () => null);
async function offlineWeb(p) {
  const url = new URL(p.baseUrl);
  const [local, rules] = [onThisDevice(url.hostname), upToBrowser(url)];
  const plain = rules && url.protocol === 'http:';
  if (plain && typeof GestureEvent !== 'undefined') return `Safari does not open ${url.origin} from a page like this, and no browser on an iPhone does. They want an address that begins with https. Take Chrome on a computer or the app, or give the machine such an address. Settings says how, under Your machines.`;
  const state = rules && await mayOpen(url);
  if (state === 'denied') return `This browser is set not to let the page reach ${local ? 'programs on this device' : 'your network'}. You can change that in its settings for this page, next to the address. Then try again.`;
  const checks = ['it is running', `it accepts requests from ${location.origin}`, state === 'prompt' && 'you said yes when the browser asked', plain && !local && !('targetAddressSpace' in Request.prototype) && 'its address begins with https'].filter(Boolean);
  return `${p.name} is not answering at ${url.host}. Check that ${checks.slice(0, -1).join(', that ')}, and that ${checks.at(-1)}. Settings says how, under Your machines.`;
}

async function offline(p) {
  const { host, hostname } = new URL(p.baseUrl);
  const here = typeof location === 'undefined' ? 'http://localhost:8766' : location.origin;
  if (!isNearHost(hostname)) return new ModelError(`Could not reach ${p.name}. Check your connection. If other sites work, this service may not accept requests from browser apps.`, 'offline');
  if (WEB) return new ModelError(await offlineWeb(p), 'offline');
  const local = onThisDevice(hostname);
  const tip = p.kind === 'ollama' ? (local ? 'Start Ollama and try again.' : 'Check that it is awake and that Ollama there was started with OLLAMA_HOST=0.0.0.0.')
    : p.kind === 'quotio' ? 'Open Quotio and check that its proxy is running.'
    : p.kind === 'lmstudio' ? 'Check that it is awake, and that the LM Studio server is on with "Enable CORS" and "Serve on local network".'
      : `Check that it is awake, the server is running, and it accepts browser requests (CORS) from ${here}.`;
  return new ModelError(`${p.name} is not answering at ${host}. ${tip}`, 'offline');
}

const dropped = (p) => new ModelError(`The connection to ${p.name} dropped in the middle of the reply.`, 'offline');

// How many seconds a service wants to be left alone. For limits per day, OpenRouter names the moment they end instead.
const askedWait = (res) => {
  const until = Number(res.headers.get('x-ratelimit-reset'));
  return Number(res.headers.get('retry-after')) || (until > 1e12 ? Math.max(1, Math.round((until - Date.now()) / 1000)) : undefined);
};
export const LONG = 90; // seconds. Nobody waits longer than that for a model while another one could go on.

async function call(p, url, { body, signal, timeout } = {}) {
  if (p.kind === 'chatgpt') {
    // The page has no key for this one. The local server adds the sign-in and passes the answer on as it comes.
    const res = await p.via(body ? 'responses' : 'models', body, signal);
    if (!res.ok) throw toError(res.status, await res.text().catch(() => ''), p, askedWait(res));
    return res;
  }
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (p.key) headers.Authorization = `Bearer ${p.key}`;
  const to = new URL(url);
  if (/(^|\.)anthropic\.com$/.test(to.hostname)) Object.assign(headers, { 'x-api-key': p.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' });
  const asks = timeout && upToBrowser(to) && await mayOpen(to) === 'prompt'; // then you need a moment to answer
  const limit = asks ? 60_000 : timeout;
  const signals = [signal, limit && AbortSignal.timeout(limit)].filter(Boolean);
  let res;
  try {
    res = await fetch(url, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body), signal: signals.length ? AbortSignal.any(signals) : undefined, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error', ...(upToBrowser(to) && to.protocol === 'http:' && !onThisDevice(to.hostname) && !to.hostname.endsWith('.local') && { targetAddressSpace: 'local' }) });
  } catch (e) {
    if (signal?.aborted) throw new ModelError('Stopped.', 'stopped');
    if (e.name === 'TimeoutError') throw new ModelError(`${p.name} did not answer in time.${asks ? ' If the browser asks whether this page may reach it, say yes, and try again.' : ''}`, 'offline');
    throw await offline(p);
  }
  if (!res.ok) throw toError(res.status, await res.text().catch(() => ''), p, askedWait(res));
  return res;
}

// ---------- models ----------

const positive = (...values) => values.map(Number).find((n) => Number.isFinite(n) && n > 0) ?? null;
// Prices are per token. A few services list them per million tokens instead, which no token could cost.
const price = (...values) => {
  const v = values.find((x) => x !== undefined && x !== null && x !== '');
  const n = Number(v);
  return v === undefined || !Number.isFinite(n) || n < 0 ? null : n > 0.01 ? n / 1e6 : n;
};

function describe(m) {
  const id = typeof m === 'string' ? m : m?.id || m?.model || m?.name;
  if (typeof id !== 'string' || !id || /(^|[-_/])(embed|embedding|rerank|whisper|tts|moderation)/i.test(id)) return null;
  if (m.pricing && id.endsWith(':batch')) return null; // half the price at OpenRouter, but for bulk jobs that may take a day
  if (m.model_spec) return describeDeeper(m, id);
  const can = Array.isArray(m.supported_parameters) ? m.supported_parameters : null;
  const inputs = m.architecture?.input_modalities;
  const cost = m.pricing || {};
  return {
    id,
    name: typeof (m.name || m.display_name) === 'string' ? m.name || m.display_name : id,
    context: positive(m.context_length, m.top_provider?.context_length, m.max_model_len, m.context_window, m.loaded_context_length, m.max_context_length, m.max_input_tokens, m.meta?.n_ctx, m.meta?.n_ctx_train),
    priceIn: price(cost.prompt, cost.input), priceOut: price(cost.completion, cost.output),
    priceRead: price(cost.input_cache_read), priceWrite: price(cost.input_cache_write),
    tools: can ? can.includes('tools') : null,
    vision: Array.isArray(inputs) ? inputs.includes('image') : null,
    effort: can ? can.includes('reasoning') || can.includes('reasoning_effort') : null,
    params: can,
  };
}

// Venice keeps the facts about a model one level deeper, with prices per million tokens.
function describeDeeper(m, id) {
  const { name, pricing = {}, capabilities: can = {}, availableContextTokens, offline } = m.model_spec;
  if (offline || (m.type && m.type !== 'text')) return null;
  const each = (x) => (Number.isFinite(x?.usd) ? x.usd / 1e6 : null);
  return {
    id, name: name || id, context: positive(availableContextTokens, m.context_length),
    priceIn: each(pricing.input), priceOut: each(pricing.output), priceRead: each(pricing.cache_input), priceWrite: each(pricing.cache_write),
    tools: can.supportsFunctionCalling ?? null, vision: can.supportsVision ?? null, effort: can.supportsReasoningEffort ?? null, params: null,
  };
}

// The plan's own list: slug, display_name, and what it says about windows and thinking.
function describePlan(m) {
  const id = m.slug || m.id;
  if (typeof id !== 'string') return null;
  const inputs = m.input_modalities;
  return { id, name: m.display_name || id, context: positive(m.context_window, m.max_context_window, m.context_length), priceIn: null, priceOut: null, priceRead: null, priceWrite: null, tools: true, vision: Array.isArray(inputs) ? inputs.includes('image') : null, effort: true, plan: true };
}

export async function listModels(p, signal) {
  const started = performance.now();
  const res = await call(p, `${p.baseUrl}/models`, { signal, timeout: 9000 });
  const ms = Math.round(performance.now() - started);
  const data = await res.json().catch(() => { throw new ModelError(`${p.name} answered, but not with a list of models. Check the address.`); });
  const rows = Array.isArray(data) ? data : data?.data || data?.models;
  if (!Array.isArray(rows)) throw new ModelError(`${p.name} answered, but not with a list of models. Check the address.`);
  const models = (p.kind === 'chatgpt' ? rows.filter((m) => (m.visibility ?? 'list') === 'list').map(describePlan) : rows.map(describe)).filter(Boolean);
  if (p.kind === 'lmstudio') {
    // LM Studio's own list also knows window sizes and what a model can do.
    const more = await call(p, `${originOf(p)}/api/v0/models`, { signal, timeout: 4000 }).then((r) => r.json()).then((d) => new Map(d.data.map((m) => [m.id, m]))).catch(() => null);
    for (const m of more ? models : []) {
      const x = more.get(m.id);
      if (x) Object.assign(m, { context: positive(x.loaded_context_length, x.max_context_length, m.context), vision: x.type === 'vlm', tools: Array.isArray(x.capabilities) ? x.capabilities.includes('tool_use') : m.tools });
    }
  }
  if (p.kind === 'ollama') {
    const tags = await call(p, `${originOf(p)}/api/tags`, { signal, timeout: 4000 }).then((r) => r.json()).then((d) => new Map(d.models.map((m) => [m.model || m.name, m]))).catch(() => new Map());
    for (const m of models) { const x = tags.get(m.id); m.name = m.id.split('/').pop(); if (x) m.facts = [x.details?.parameter_size, x.size > 1e8 && `${(x.size / 1e9).toFixed(1)} GB`].filter(Boolean).join(', '); }
  }
  return { models: models.sort((a, b) => a.name.localeCompare(b.name)), ms };
}

// Ollama says what a model can do only when asked about it by name.
export async function inspectModel(p, id, signal) {
  if (p.kind !== 'ollama') return {};
  const d = await (await call(p, `${originOf(p)}/api/show`, { body: { model: id }, signal, timeout: 15_000 })).json();
  const has = (c) => (Array.isArray(d.capabilities) ? d.capabilities.includes(c) : null);
  const max = positive(...Object.entries(d.model_info || {}).filter(([k]) => k.endsWith('.context_length')).map(([, v]) => v));
  // DeepSeek R1 and the abliterated models made from it are listed with tools, but their template never passes them
  // on: the same number of tokens arrives with and without. Such a model gets its tools in the text instead.
  const dropped = has('tools') && !d.renderer && d.template?.length > 60 && !/tools/i.test(d.template);
  return { max, tools: dropped ? false : has('tools'), vision: has('vision'), effort: has('thinking') };
}

// Has an Ollama machine download a model, and tells how far it is. Stopping keeps the parts that are there already.
export async function pullModel(p, name, signal, onStep) {
  const res = await call(p, `${originOf(p)}/api/pull`, { body: { model: name }, signal });
  const parts = new Map();
  for await (const line of lines(res, p, signal)) {
    let step;
    try { step = JSON.parse(line); } catch { continue; }
    if (step.error) throw new ModelError(/file does not exist|manifest/i.test(step.error) ? `There is no model called ${name}. Copy the name from ollama.com or Hugging Face.` : `${p.name}: ${step.error}`);
    if (step.total) parts.set(step.digest, [step.completed || 0, step.total]);
    const [done, total] = [...parts.values()].reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0]);
    onStep({ done, total, status: step.status || '' });
    if (step.status === 'success') return;
  }
  throw new ModelError(`${p.name} stopped before the download was complete. Press Get again and it goes on from there.`);
}

// ---------- neutral conversation to each server's format ----------

const parse = (args) => { try { const v = JSON.parse(args || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };

const withReminder = (m) => (m.reminder ? `${m.text}\n\n${m.reminder}` : m.text);
const withThought = (m) => (m.thought ? `<thinking>\n${m.thought}\n</thinking>${m.text ? `\n\n${m.text}` : ''}` : m.text);
const withTail = (m) => (m.tail ? `${m.text}\n\n${m.tail}` : m.text);

// Neighbouring user messages become one, because several services only accept turns that alternate.
function push(out, next) {
  const last = out.at(-1);
  if (next.role === 'user' && last?.role === 'user') out[out.length - 1] = { ...last, text: `${last.text}\n\n${next.text}`, images: [...(last.images || []), ...(next.images || [])], reminder: next.reminder || last.reminder };
  else out.push(next);
}

// A few models refuse a conversation that holds tool calls of another model, for example because a signature of
// their own is missing. For them those steps are told in words. Nothing is left out.
function inWords(messages) {
  const out = [];
  for (const m of messages) {
    if (m.foreign && m.role === 'assistant' && m.calls?.length) push(out, { ...m, calls: [], text: [m.text, ...m.calls.map((c) => `[Called ${c.name} with ${c.args}]`)].filter(Boolean).join('\n') });
    else if (m.foreign && m.role === 'tool') push(out, { role: 'user', text: `[Result of ${m.name}]\n${m.text}`, reminder: m.reminder });
    else push(out, m);
  }
  return out;
}

// marks: tells the service up to where it may reuse what it has read, so a long context costs a fraction.
//   'all'    Claude: the part that never changes, and the service moves the second mark along by itself
//   'blocks' Qwen: the same part, and the newest message of the user
// lasting: keep that part for an hour instead of five minutes, for people who switch back and forth.
function toOpenAI(messages, { vision, marks, lasting, wantsThinking }) {
  const out = messages.map((m) => {
    if (m.role === 'system' && marks) return { role: 'system', content: [{ type: 'text', text: m.text, cache_control: { type: 'ephemeral', ...(lasting && marks === 'all' && { ttl: '1h' }) } }, ...(m.tail ? [{ type: 'text', text: m.tail }] : [])] };
    if (m.role === 'system') return { role: 'system', content: withTail(m) };
    if (m.role === 'user' && m.images?.length) {
      return vision === false ? { role: 'user', content: `${withReminder(m)}\n\n${pictureNote(m.images.length)}` }
        : { role: 'user', content: [{ type: 'text', text: withReminder(m) || 'See the attached image.' }, ...m.images.map((url) => ({ type: 'image_url', image_url: { url } }))] };
    }
    if (m.role === 'assistant') {
      const inField = wantsThinking && m.calls?.length; // these models insist on the field, whoever wrote the message
      const msg = { role: 'assistant', content: (inField ? m.text : withThought(m)) || (m.calls?.length ? null : '…') };
      if (m.calls?.length) msg.tool_calls = m.calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(parse(c.args)) } }));
      if (inField) msg.reasoning_content = msg.reasoning = m.own?.reasoning_content || m.own?.reasoning || m.thought || m.text || 'Next step.';
      return { ...msg, ...m.own }; // thinking goes back only to the model that wrote it
    }
    if (m.role === 'tool') return { role: 'tool', tool_call_id: m.id, content: withReminder(m) || '(no output)' };
    return { role: m.role, content: withReminder(m) };
  });
  if (marks === 'blocks') {
    const m = out.findLast((x) => x.role === 'user');
    if (typeof m?.content === 'string') m.content = [{ type: 'text', text: m.content }];
    const last = m?.content?.findLast?.((x) => x.type === 'text');
    if (last) last.cache_control = { type: 'ephemeral' };
  }
  return out;
}

function toOllama(messages, { vision }) {
  return messages.map((m) => {
    if (m.role === 'system') return { role: 'system', content: withTail(m) };
    if (m.role === 'user' && m.images?.length) return vision === false ? { role: 'user', content: `${withReminder(m)}\n\n${pictureNote(m.images.length)}` } : { role: 'user', content: withReminder(m), images: m.images.map((u) => u.slice(u.indexOf(',') + 1)) };
    if (m.role === 'assistant') return { role: 'assistant', content: withThought(m) || '', ...(m.own?.thinking && { thinking: m.own.thinking }), ...(m.calls?.length && { tool_calls: m.calls.map((c) => ({ id: c.id, function: { name: c.name, arguments: parse(c.args) } })) }) };
    if (m.role === 'tool') return { role: 'tool', tool_name: m.name, tool_call_id: m.id, content: withReminder(m) || '(no output)' };
    return { role: m.role, content: withReminder(m) };
  });
}

// ---------- tools for models that have no tool support ----------

const TEXT_TOOLS = (tools) => `

Tools
You use a tool by writing a block like this, as the last thing in your reply:
<tool_call>
{"name": "read_file", "arguments": {"path": "src/app.js"}}
</tool_call>
Then stop. The result comes back in the next message inside <tool_result>. Write one block per call, always as valid JSON. When the work is done, reply without any block.

${tools.map(({ function: f }) => `${f.name}(${Object.entries(f.parameters.properties || {}).map(([k, v]) => `${k}${f.parameters.required?.includes(k) ? '' : '?'}: ${v.enum ? v.enum.map((e) => `"${e}"`).join('|') : v.type}`).join(', ')})\n  ${f.description}`).join('\n')}`;

function asTextTools(messages, tools) {
  const out = [];
  for (const m of messages) {
    if (m.role === 'system') push(out, { ...m, text: m.text + TEXT_TOOLS(tools) });
    else if (m.role === 'assistant') push(out, { role: 'assistant', text: [withThought(m), ...(m.calls || []).map((c) => `<tool_call>\n${JSON.stringify({ name: c.name, arguments: parse(c.args) })}\n</tool_call>`)].filter(Boolean).join('\n') });
    else if (m.role === 'tool') push(out, { role: 'user', text: `<tool_result name="${m.name}">\n${m.text}\n</tool_result>`, reminder: m.reminder });
    else push(out, m);
  }
  return out;
}

export const FORMS = { toOpenAI, toOllama, asTextTools, inWords }; // for testing/rules.mjs

// Where the JSON object that begins at `from` ends, found by counting braces outside of strings. 0 if it never does.
function objectEnd(text, from) {
  let depth = 0;
  let quoted = false;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false; } else if (c === '"') quoted = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i + 1;
  }
  return 0;
}
// Start and end of each {"name": …} object in a text.
function jsonObjects(text) {
  const found = [];
  const re = /\{\s*"(name|function|type)"/g;
  let m;
  while ((m = re.exec(text)) && found.length < 30) {
    const end = objectEnd(text, m.index);
    if (!end) break;
    found.push([m.index, end]);
    re.lastIndex = end;
  }
  return found;
}

// A model that gets the earlier steps in words, see inWords(), may write its next one down in the same way. It means a
// call. What it writes after that is made up, because it has not seen any result yet.
const TOLD = /(?:^|\n)\[Called ([\w-]+) with (?=\{)/;
export function toldCalls(text, tools) {
  const calls = [];
  let first = text.length;
  for (const m of text.matchAll(new RegExp(TOLD, 'g'))) {
    const from = m.index + m[0].length;
    const args = text.slice(from, objectEnd(text, from));
    if (!tools.some((t) => t.function.name === m[1])) continue;
    try { JSON.parse(args); } catch { continue; }
    calls.push({ name: m[1], args });
    first = Math.min(first, m.index);
  }
  return { text: calls.length ? text.slice(0, first).trim() : text, calls };
}

// Models write tool calls as text in several house styles. Only names from the current tool list count, and only
// what comes before the first call is kept as the reply: the rest was written without seeing any result.
// `seen` is what the model has read so far. A call that is copied from there is a quotation, not a call.
const CALL_START = /<tool_call>|<function=|\[TOOL_CALLS\]|<\|python_tag\|>|<[|｜]\s*(?:DSML|tool[▁_ ]calls?[▁_ ])|<(?:function_calls|invoke name=)|(^|\n)\s*(```(json|tool_call|tool_code)?\s*)?\[?\s*\{\s*"name"\s*:\s*"\w+"\s*,\s*"(arguments|parameters)"/;
const mark = (words) => `<[|｜]\\s*${words.replaceAll(' ', '[▁_ ]')}\\s*[|｜]>`;
const MARKED_CALL = new RegExp(`${mark('tool call begin')}([\\s\\S]*?)(?:${mark('tool sep')}|${mark('tool call argument begin')})([\\s\\S]*?)(?:${mark('tool call end')}|${mark('tool calls end')}|$)`, 'g');
const TAGGED_CALL = /<(?:[|｜]DSML[|｜])?invoke name="([\w-]+)"\s*>([\s\S]*?)(?:<\/(?:[|｜]DSML[|｜])?invoke>|$)/g;
const TAGGED_VALUE = /<(?:[|｜]DSML[|｜])?parameter name="([\w-]+)"(?:\s+string="(true|false)")?\s*>([\s\S]*?)<\/(?:[|｜]DSML[|｜])?parameter>/g;
export function parseTextCalls(text, tools, seen = '') {
  const known = new Map(tools.map((t) => [t.function.name, t.function.parameters.properties || {}]));
  const squash = (t) => t.replace(/\s+/g, '');
  const read = squash(seen);
  const calls = [];
  let first = text.length;
  const add = (at, source, name, args) => {
    if (!known.has(name) || (read && read.includes(squash(source)))) return;
    calls.push({ name, args: typeof args === 'string' ? args : JSON.stringify(args ?? {}) });
    first = Math.min(first, at);
  };
  const fromJson = (at, s, strict) => {
    try {
      for (const c of [JSON.parse(s)].flat()) {
        const f = c?.function && typeof c.function === 'object' ? c.function : c;
        const args = f?.arguments ?? f?.parameters;
        if (f?.name && (!strict || (args && /object|string/.test(typeof args)))) add(at, s, f.name, args);
      }
      return true;
    } catch { return false; }
  };
  const typed = (name, key, value) => { const v = value.replace(/^\n|\n$/g, ''); if (known.get(name)?.[key]?.type === 'string') return v; try { return JSON.parse(v); } catch { return v; } };
  const pairs = (name, body, re) => Object.fromEntries([...body.matchAll(re)].map((m) => [m[1].trim(), typed(name, m[1].trim(), m[2])]));
  const functionTag = (at, s) => {
    const f = /<function=([\w-]+)>([\s\S]*?)(?:<\/function>|$)/.exec(s);
    if (f) add(at + f.index, f[0], f[1], pairs(f[1], f[2], /<parameter=([\w-]+)>([\s\S]*?)<\/parameter>/g));
    return Boolean(f);
  };
  for (const m of text.matchAll(/<tool_call>([\s\S]*?)(?:<\/tool_call>|$)/g)) {
    const s = m[1].trim();
    if (fromJson(m.index, s) || functionTag(m.index, s)) continue;
    const name = /^([\w-]+)/.exec(s)?.[1];
    if (name) add(m.index, s, name, pairs(name, s, /<arg_key>([\s\S]*?)<\/arg_key>\s*<arg_value>([\s\S]*?)<\/arg_value>/g));
  }
  if (!calls.length) functionTag(0, text);
  // DeepSeek R1 to V3.1: begin mark, name, separator, arguments, end mark. Kimi writes nearly the same.
  if (!calls.length) {
    for (const m of text.matchAll(MARKED_CALL)) {
      const [type, rest] = [m[1].trim(), m[2].trim()];
      const named = /^([\w-]+)\s*(?=```|\{)/.exec(rest); // "function", separator, name, and then the arguments in a code fence
      const args = (named ? rest.slice(named[0].length) : rest).replace(/^```(?:json)?\s*|\s*```$/g, '');
      add(m.index, m[0], named ? named[1] : type.replace(/^functions\./, '').replace(/:\d+$/, ''), args || '{}');
    }
  }
  // DeepSeek V3.2 and V4: one tag per call and one per argument, which says if its value is plain text or JSON.
  if (!calls.length) {
    for (const m of text.matchAll(TAGGED_CALL)) {
      add(m.index, m[0], m[1], Object.fromEntries([...m[2].matchAll(TAGGED_VALUE)].map(([, key, plain, value]) => [key, plain === 'true' ? value : typed(m[1], key, value)])));
    }
  }
  if (!calls.length && text.includes('[TOOL_CALLS]')) {
    const at = text.indexOf('[TOOL_CALLS]');
    for (const s of text.slice(at).split('[TOOL_CALLS]').slice(1)) { const named = /^\s*([\w-]+)\s*(?:\[ARGS\])?\s*(\{[\s\S]*\})/.exec(s); if (named) add(at, s, named[1], named[2]); else fromJson(at, s.trim()); }
  }
  // Bare JSON in the reply, with or without a code fence. Many small models write their calls like this.
  if (!calls.length) for (const [from, to] of jsonObjects(text)) fromJson(from, text.slice(from, to), true);
  if (!calls.length) return { text, calls };
  return { text: text.slice(0, first).replace(/(<\|python_tag\|>|```(json|tool_call|tool_code)?|\[|<(?:[|｜][^<>\n]{0,30})?(?:begin|calls)[|｜]?>)\s*$/, '').trim(), calls };
}

// Some models put their thinking in the reply between <think> tags, or only close the tag.
export function splitThinking(raw) {
  const open = /^\s*<think(?:ing)?>/.exec(raw);
  const close = /<\/think(?:ing)?>/.exec(raw);
  if (open) return close ? { thinking: raw.slice(open[0].length, close.index).trim(), text: raw.slice(close.index + close[0].length).trimStart() } : { thinking: raw.slice(open[0].length).trimStart(), text: '' };
  if (close && !raw.slice(0, close.index).includes('```')) return { thinking: raw.slice(0, close.index).trim(), text: raw.slice(close.index + close[0].length).trimStart() };
  return { thinking: '', text: /^\s*<(t(h(i(n(k(i(n(g)?)?)?)?)?)?)?)?$/.test(raw) ? '' : raw };
}

// ---------- streaming ----------

// Local models can take minutes to read a full window before the first word, so waits are generous.
// How long a silent connection is given: 15 minutes until the first piece, because a model at home may have to read a
// long conversation first, and 4 minutes between two pieces. It is asked every few seconds. If it was not asked for much
// longer than that, this computer slept. What was open to another computer is dead then, so it gets only a moment more.
const MINUTE = 60_000;
const SLEPT = 2.5 * MINUTE; // a hidden tab is asked once a minute
export function patience(far, start) {
  let left = 15 * MINUTE;
  let before = start;
  return {
    heard() { left = 4 * MINUTE; },
    isOver(now) {
      const gap = now - before;
      before = now;
      if (gap > SLEPT) left = far ? Math.min(left, 20_000) : left; else left -= gap;
      return left <= 0;
    },
  };
}

async function* lines(res, p, signal) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let silent = true;
  const wait = patience(p.kind === 'chatgpt' || !/^(localhost|127\.|\[::1\]$)/.test(new URL(p.baseUrl).hostname), Date.now());
  let clock;
  const late = new Promise((_, reject) => { clock = setInterval(() => { if (wait.isOver(Date.now())) reject(Object.assign(new ModelError(`${p.name} stopped sending.`, 'offline'), { silent })); }, 2000); });
  late.catch(() => {});
  try {
    for (;;) {
      let got;
      try { got = await Promise.race([reader.read(), late]); } catch (e) {
        if (signal?.aborted) throw new ModelError('Stopped.', 'stopped');
        throw e instanceof ModelError ? e : dropped(p);
      }
      if (got.done) break;
      wait.heard();
      silent = false;
      buffer += decoder.decode(got.value, { stream: true });
      const parts = buffer.split('\n');
      buffer = parts.pop();
      yield* parts;
    }
    if (buffer.trim()) yield buffer;
  } finally { clearInterval(clock); reader.cancel().catch(() => {}); }
}

// Joins pieces of structured thinking so they can be sent back exactly as they came.
function mergeDetails(all, pieces) {
  for (const d of pieces) {
    const last = all.at(-1);
    if (last && last.type === d.type && last.index === d.index && (d.id == null || last.id == null || last.id === d.id) && d.type !== 'reasoning.encrypted') {
      for (const k of ['text', 'summary']) if (d[k]) last[k] = (last[k] || '') + d[k];
      for (const k of ['signature', 'id', 'format']) if (d[k]) last[k] = d[k];
    } else all.push({ ...d });
  }
}

// Weak models can fall into writing the same thing over and over, for many minutes. Returns how much of the end is
// repetition: a long passage three times in a row, or a short one filling about a thousand characters.
export function looping(t) {
  if (t.length < 700) return 0;
  const from = t.length - 60;
  const before = t.lastIndexOf(t.slice(from), from - 1);
  if (before < 0) return 0;
  const step = from - before;
  const times = step >= 200 ? 3 : Math.ceil(900 / step) + 2;
  return t.length >= step * times && t.slice(-step * times, -step) === t.slice(-step * (times - 1)) ? step * (times - 1) : 0;
}

const text = (v) => (typeof v === 'string' ? v : Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : x?.text || '')).join('') : '');

// Reads one reply as it comes. A reply that breaks off throws, and nothing of it was carried out.
export async function streamReply({ provider: p, model, info = {}, messages, tools = [], effort = 'default', window: size, most = 0, watch = false, steady = false, textTools = false, privacy = true, session = '', lasting = false, signal, onDelta = () => {} }) {
  const offered = textTools ? [] : tools;
  const whole = info.inWords ? inWords(messages) : messages;
  const convo = textTools && tools.length ? asTextTools(whole, tools) : whole;
  const native = p.kind === 'ollama';
  const plan = p.kind === 'chatgpt';
  const router = p.kind === 'openrouter';
  const claude = router && /^~?anthropic\//.test(model);
  // Some models ship with settings made for chat: very random, and with a penalty for repeating words. Code has to be
  // copied exactly, so both work against it. Models that think first need a little more freedom.
  const takes = (name) => !info.params || info.params.includes(name); // GPT and Claude models that think take no temperature
  const calm = steady && takes('temperature') ? { temperature: info.effort && effort !== 'off' ? 0.6 : 0.3, ...(takes('presence_penalty') && { presence_penalty: 0 }), ...(takes('frequency_penalty') && { frequency_penalty: 0 }) } : {};
  const body = plan
    ? { model, ...toResponses(convo, info), stream: true, store: false, ...(!info.simple && { include: ['reasoning.encrypted_content'], prompt_cache_key: session }) }
    : native
    ? { model, messages: toOllama(convo, info), stream: true, keep_alive: '30m', options: { num_ctx: size, ...(most && { num_predict: most }), ...calm, ...(steady && { repeat_penalty: 1 }) } }
    : { model, messages: toOpenAI(convo, { vision: info.vision, marks: claude ? 'all' : router && /^qwen\//.test(model) ? 'blocks' : '', lasting, wantsThinking: info.wantsThinking }), stream: true, stream_options: { include_usage: true }, ...(most && { max_tokens: most }), ...calm };
  if (offered.length) { body.tools = plan ? toolsFor(offered) : offered; if (!native) body.tool_choice = 'auto'; }
  if (claude) body.cache_control = { type: 'ephemeral' };
  if (plan && !body.reasoning && info.effort !== false && !info.simple) body.reasoning = { summary: 'auto' };
  if (router && session) body.session_id = session; // sends every model back to the host that already read this conversation
  if (router && privacy) body.provider = { data_collection: 'deny' };
  if (effort !== 'default' && info.effort !== false) {
    if (plan) body.reasoning = { effort: effort === 'off' ? 'none' : effort, summary: 'auto' };
    else if (native) body.think = effort === 'off' ? false : effort; else if (router) body.reasoning = { effort: effort === 'off' ? 'none' : effort }; else body.reasoning_effort = effort === 'off' ? 'none' : effort;
  }

  const started = performance.now();
  const res = await call(p, native ? `${originOf(p)}/api/chat` : `${p.baseUrl}/chat/completions`, { body, signal });

  let raw = '';
  let thought = '';
  let thoughtField = null;
  let finish = null;
  let usage = null;
  let first = 0;
  let last = 0;
  let checked = 0;
  let done = false;
  const seen = {};
  const details = [];
  const slots = [];
  const byIndex = new Map();
  const view = () => {
    const split = thoughtField ? { thinking: thought, text: raw } : splitThinking(raw);
    const cuts = [CALL_START, ...(info.inWords ? [TOLD] : [])].map((re) => split.text.search(re)).filter((at) => at !== -1);
    return { ...split, shown: cuts.length ? split.text.slice(0, Math.min(...cuts)).trimEnd() : split.text };
  };
  const take = (delta) => {
    if (!delta) return;
    const now = performance.now();
    const content = text(delta.content);
    const field = ['reasoning_content', 'reasoning', 'thinking'].find((k) => typeof delta[k] === 'string' && delta[k]);
    if (content || field || delta.tool_calls?.length) { first ||= now; last = now; }
    if (content) raw += content;
    if (field) { thought += delta[field]; thoughtField = field; }
    if (Array.isArray(delta.reasoning_details)) mergeDetails(details, delta.reasoning_details);
    for (const c of delta.tool_calls || []) {
      const at = c.index ?? c.function?.index;
      let slot = at != null ? byIndex.get(at) : c.id ? slots.find((s) => s.pid === c.id) : slots.at(-1);
      if (!slot || (c.id && slot.pid && c.id !== slot.pid && c.function?.name)) { slot = { pid: '', name: '', args: '' }; slots.push(slot); if (at != null) byIndex.set(at, slot); }
      if (c.id) slot.pid ||= c.id;
      const name = c.function?.name || '';
      if (name && name !== slot.name && !slot.args) slot.name += name;
      const args = c.function?.arguments;
      if (args) slot.args += typeof args === 'string' ? args : JSON.stringify(args);
    }
    if (watch && raw.length + thought.length > checked + 400) {
      checked = raw.length + thought.length;
      const extra = [looping(raw), looping(thought)];
      if (extra[0]) raw = raw.slice(0, -extra[0]);
      if (extra[1]) thought = thought.slice(0, -extra[1]);
      if (extra[0] || extra[1]) finish = 'loop';
    }
    const v = view();
    onDelta({ text: v.shown, thinking: v.thinking, writing: slots.at(-1) || null });
  };

  if (!native && /application\/json/i.test(res.headers.get('content-type') || '')) {
    // A server that ignores stream: true and sends one whole answer.
    const whole = await res.json();
    if (whole.error) throw toError(200, JSON.stringify(whole), p);
    take(whole.choices?.[0]?.message);
    finish = whole.choices?.[0]?.finish_reason;
    usage = whole.usage;
    done = true;
  } else {
    for await (const line of lines(res, p, signal)) {
      let s = line.trim();
      if (!native) { if (!s.startsWith('data:')) continue; s = s.slice(5).trim(); if (s === '[DONE]') { done = true; break; } }
      if (!s) continue;
      let chunk;
      try { chunk = JSON.parse(s); } catch { continue; }
      const failed = chunk.error || chunk.choices?.[0]?.error;
      if (failed) throw toError(Number(failed.code) || 500, JSON.stringify({ error: failed }), p);
      if (native) {
        take(chunk.message);
        if (finish === 'loop') break; // leaving the loop closes the connection, and the server stops writing
        if (chunk.done) { finish = chunk.done_reason; usage = chunk; done = true; break; }
        continue;
      }
      if (plan) {
        const got = readEvent(chunk, seen);
        if (got.error) throw toError(got.error.code === 'rate_limit_exceeded' ? 429 : 500, JSON.stringify({ error: got.error, code: got.error.code }), p);
        if (got.keep) details.push(got.keep);
        take(got.delta);
        if (finish === 'loop') break;
        if (got.end) { ({ finish, usage } = got.end); done = true; break; }
        continue;
      }
      if (chunk.usage) usage = chunk.usage;
      const choice = chunk.choices?.[0];
      take(choice?.delta || choice?.message);
      if (finish === 'loop') break;
      if (choice?.finish_reason) finish = choice.finish_reason;
    }
  }
  if (signal?.aborted) throw new ModelError('Stopped.', 'stopped');
  if (plan && !done && finish !== 'loop') throw dropped(p);

  const end = view();
  let calls = slots.filter((c) => c.name);
  let reply = end.text;
  if (!calls.length && tools.length) {
    let found = info.inWords ? toldCalls(reply, tools) : { text: reply, calls: [] };
    // The big hosted models never write calls as text in the other ways, so there one in the text is only talk about it.
    if (!found.calls.length && !plan && !/^~?(anthropic|openai|google|x-ai)\//.test(model)) found = parseTextCalls(reply, tools, messages.filter((m) => m.role === 'tool' || m.role === 'user').map((m) => m.text).join('\n'));
    // Small models often write down a whole chain of steps before seeing any result. Looking around in one go is
    // fine, but a change that comes after an unread result is a guess, so the chain is cut there.
    const LOOKS = /^(list_files|find_files|search_files|read_file)$/;
    const blind = found.calls.findIndex((c, i) => i > 0 && (!LOOKS.test(c.name) || !LOOKS.test(found.calls[0].name)));
    calls = found.calls.slice(0, blind === -1 ? undefined : blind).map((c) => ({ pid: '', ...c }));
    reply = found.text;
  }
  const count = native
    ? { in: usage?.prompt_eval_count || 0, out: usage?.eval_count || 0, cached: usage?.prompt_eval_cached_count || 0, cost: 0 }
    : { in: usage?.prompt_tokens || 0, out: usage?.completion_tokens || 0, cached: usage?.prompt_tokens_details?.cached_tokens || 0, written: usage?.prompt_tokens_details?.cache_write_tokens || 0, cost: plan ? 0 : typeof usage?.cost === 'number' ? usage.cost : null };
  const seconds = native ? (usage?.eval_duration || 0) / 1e9 : (last - first) / 1000;
  return {
    text: reply, thinking: end.thinking, calls, finish, counted: Boolean(usage), usage: count,
    open: !done && !finish, // it ended without saying so, which can also mean that it was cut off on the way
    // What this model needs back to continue its own train of thought. Other models never receive it.
    own: details.length ? { reasoning_details: details } : thoughtField ? { [thoughtField]: thought } : null,
    stats: { first: first ? Math.round(first - started) : null, ms: Math.round(performance.now() - started), speed: count.out > 4 && seconds > 0.2 ? count.out / seconds : null },
  };
}

// The window Ollama is really using, once the model is loaded.
export async function loadedWindow(p, id) {
  if (p.kind !== 'ollama') return null;
  const d = await (await call(p, `${originOf(p)}/api/ps`, { timeout: 5000 })).json();
  return positive(d.models?.find((m) => m.model === id || m.name === id)?.context_length);
}
