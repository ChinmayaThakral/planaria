// The Responses API, which OpenAI uses for requests on a ChatGPT plan. Turns the neutral conversation into its
// items and its events back into the same small pieces every other service delivers.

import { pictureNote } from './text.js';

const parse = (args) => { try { const v = JSON.parse(args || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? args : '{}'; } catch { return '{}'; } };

export function toResponses(messages, { vision }) {
  const input = [];
  let instructions = '';
  let tail = '';
  for (const m of messages) {
    if (m.role === 'system') { instructions = m.text; tail = m.tail || ''; continue; }
    const text = m.reminder ? `${m.text}\n\n${m.reminder}` : m.text;
    if (m.role === 'user') {
      const images = (vision === false && m.images?.length) ? [{ type: 'input_text', text: pictureNote(m.images.length) }] : (m.images || []).map((url) => ({ type: 'input_image', image_url: url }));
      input.push({ type: 'message', role: 'user', content: [{ type: 'input_text', text: text || 'See the attached image.' }, ...images] });
    }
    if (m.role === 'assistant') {
      for (const item of m.own?.reasoning_details || []) input.push(item); // its own thinking, as it came
      const said = m.thought ? `<thinking>\n${m.thought}\n</thinking>${m.text ? `\n\n${m.text}` : ''}` : m.text;
      if (said) input.push({ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: said }] });
      for (const c of m.calls || []) input.push({ type: 'function_call', call_id: c.id, name: c.name, arguments: parse(c.args) });
    }
    if (m.role === 'tool') input.push({ type: 'function_call_output', call_id: m.id, output: text || '(no output)' });
  }
  // What changes now and then goes last, so everything before it can be reused.
  if (tail) input.push({ type: 'message', role: 'developer', content: [{ type: 'input_text', text: tail }] });
  return { instructions, input };
}

export const toolsFor = (tools) => tools.map(({ function: f }) => ({ type: 'function', name: f.name, description: f.description, parameters: f.parameters, strict: false }));

// Reads one event. Returns pieces in the shape of a chat delta, and `end` once the reply is over.
export function readEvent(e, seen) {
  const at = e.output_index ?? 0;
  switch (e.type) {
    case 'response.output_text.delta': return { delta: { content: e.delta } };
    case 'response.reasoning_summary_part.added': return seen.summary ? { delta: { reasoning: '\n\n' } } : ((seen.summary = true), {});
    case 'response.reasoning_summary_text.delta': case 'response.reasoning_text.delta': return { delta: { reasoning: e.delta } };
    case 'response.output_item.added':
      return e.item?.type === 'function_call' ? { delta: { tool_calls: [{ index: at, id: e.item.call_id, function: { name: e.item.name, arguments: '' } }] } } : {};
    case 'response.function_call_arguments.delta': seen.args = (seen.args || new Set()).add(at); return { delta: { tool_calls: [{ index: at, function: { arguments: e.delta } }] } };
    case 'response.output_item.done': {
      const { item } = e;
      if (item?.type === 'reasoning' && item.encrypted_content) return { keep: { type: 'reasoning', id: item.id, summary: item.summary || [], encrypted_content: item.encrypted_content } };
      if (item?.type === 'function_call' && !seen.args?.has(at) && item.arguments) return { delta: { tool_calls: [{ index: at, function: { arguments: item.arguments } }] } };
      return {};
    }
    case 'response.completed': case 'response.incomplete': {
      const u = e.response?.usage || {};
      return { end: { finish: e.type === 'response.completed' ? 'stop' : e.response?.incomplete_details?.reason === 'max_output_tokens' ? 'length' : 'stop', usage: { prompt_tokens: u.input_tokens, completion_tokens: u.output_tokens, prompt_tokens_details: { cached_tokens: u.input_tokens_details?.cached_tokens || 0 } } } };
    }
    case 'response.failed': return { error: e.response?.error || { message: 'The reply failed.' } };
    case 'error': return { error: e.error || e };
    default: return {};
  }
}
