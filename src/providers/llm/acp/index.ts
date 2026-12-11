import type { Connection, ToolCall } from '../../../db/schema';
import { uid } from '../../../lib/id';
import type { ChatRequest, ChatResponse, LLMMessage, LLMProvider, ToolDef } from '../types';
import { getAgent, type AcpAgent } from './client';

/**
 * Chat through an ACP agent (Gemini CLI, Mistral Vibe, Codex, …) signed in with the user's own account.
 * Every request is a fresh agent session that gets the whole conversation as one prompt. ACP agents cannot take
 * Alembic's tools as functions, so the tools are described in the prompt and the agent answers with a JSON block.
 */
export class AcpProvider implements LLMProvider {
  constructor(private conn: Connection) {}

  private get command(): string {
    return String(this.conn.extra?.command ?? '').trim();
  }

  private get env(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const line of String(this.conn.extra?.env ?? '').split('\n')) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (m) out[m[1]] = m[2];
    }
    return out;
  }

  private agent(): Promise<AcpAgent> {
    if (!this.command) throw new Error(`${this.conn.name}: enter the command that starts the agent in ACP mode.`);
    return getAgent(this.command, this.env, this.conn.name);
  }

  async listModels(): Promise<string[]> {
    const a = await this.agent();
    const s = await a.newSession();
    void a.closeSession(s.sessionId);
    return s.models.length ? s.models.map((m) => m.id) : ['default'];
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    const a = await this.agent();
    const caps = await a.promptCaps();
    const s = await a.newSession();
    try {
      await a.setModel(s, req.model);
      const prompt = buildPrompt(req, !!caps.image);
      const stream = new ToolBlockFilter(req.onText);
      let text = '';
      a.listen(s.sessionId, (u) => {
        if (u?.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') {
          text += u.content.text;
          stream.push(text);
        }
      });
      const onAbort = () => a.notify('session/cancel', { sessionId: s.sessionId });
      req.signal?.addEventListener('abort', onAbort);
      let r: any;
      try {
        r = await a.request('session/prompt', { sessionId: s.sessionId, prompt });
      } finally {
        req.signal?.removeEventListener('abort', onAbort);
      }
      if (req.signal?.aborted || r?.stopReason === 'cancelled') throw new DOMException('Aborted', 'AbortError');
      if (r?.stopReason === 'refusal' && !text.trim()) throw new Error(`${this.conn.name} refused to answer.`);
      return parseReply(text, req.tools ?? []);
    } finally {
      void a.closeSession(s.sessionId);
    }
  }
}

// ---------- prompt ----------

const ROLE_NOTE =
  'You are being used as a plain chat model inside another application (Alembic Generative Studio). ' +
  'Do not use your own tools (files, shell, web search, editing code): you are not working in a code project. ' +
  'Answer only as the assistant described below.';

function toolInstructions(tools: ToolDef[]): string {
  return [
    '## Tools',
    'You cannot call functions directly here. To use tools, end your reply with exactly one fenced block like this:',
    '```tool_calls',
    '[{"name": "tool_name", "arguments": {"param": "value"}}]',
    '```',
    'The block holds a JSON array: several calls are allowed. Write any short message to the user before the block, never after it. ' +
      'Then stop: the results come back in the next message. A reply without the block is your final answer. ' +
      'Only use the tools below, with arguments that match their JSON schema.',
    '',
    ...tools.map((t) => `### ${t.name}\n${t.description}\nParameters (JSON schema): ${JSON.stringify(t.parameters)}`),
  ].join('\n');
}

const MAX_IMAGES = 8;

/** The conversation as one prompt: text with [image N] markers, and the images (newest MAX_IMAGES) as image blocks. */
function buildPrompt(req: ChatRequest, images: boolean): any[] {
  const all: string[] = [];
  for (const m of req.messages) {
    if (m.role === 'user') for (const p of m.content) if (p.type === 'image') all.push(p.dataUrl);
    if (m.role === 'tool') for (const r of m.results) all.push(...(r.images ?? []));
  }
  const firstKept = images ? Math.max(0, all.length - MAX_IMAGES) : all.length;
  let n = 0;
  const blocks: any[] = [];
  const img = (url: string) => {
    const i = n++;
    if (i < firstKept) return images ? '[an earlier image, not attached]' : '[image, not visible to this model]';
    const m = url.match(/^data:([^;,]+);base64,(.*)$/);
    if (!m) return '[image]';
    blocks.push({ type: 'image', mimeType: m[1], data: m[2] });
    return `[image ${blocks.length}]`;
  };
  const turn = (m: LLMMessage): string => {
    if (m.role === 'user') return `### User\n${m.content.map((p) => (p.type === 'text' ? p.text : img(p.dataUrl))).join('\n')}`;
    if (m.role === 'assistant') {
      const calls = m.toolCalls?.length
        ? `\n\`\`\`tool_calls\n${JSON.stringify(m.toolCalls.map((c) => ({ name: c.name, arguments: c.args ?? {} })))}\n\`\`\``
        : '';
      return `### Assistant\n${m.content}${calls}`;
    }
    return `### Tool results\n${m.results
      .map((r) => `${r.name}${r.isError ? ' (error)' : ''}: ${r.content}${(r.images ?? []).map((u) => `\n${img(u)}`).join('')}`)
      .join('\n\n')}`;
  };
  const text = [
    ROLE_NOTE,
    req.system ? `## Instructions\n${req.system}` : '',
    req.tools?.length ? toolInstructions(req.tools) : '',
    `## Conversation\n${req.messages.map(turn).join('\n\n')}`,
    '## Your turn\nWrite the next Assistant message (without the "### Assistant" heading).',
  ]
    .filter(Boolean)
    .join('\n\n');
  return [{ type: 'text', text }, ...blocks];
}

// ---------- reply ----------

const BLOCK = /```(?:tool_calls|json)?\s*(\[[\s\S]*?\])\s*```/g;

function parseJson(s: string): any {
  try {
    return JSON.parse(s);
  } catch {
    return JSON.parse(s.replace(/,\s*([\]}])/g, '$1')); // trailing commas
  }
}

function parseReply(text: string, tools: ToolDef[]): ChatResponse {
  const names = new Set(tools.map((t) => t.name));
  const toolCalls: ToolCall[] = [];
  let clean = text;
  if (names.size) {
    for (const m of text.matchAll(BLOCK)) {
      let arr: any;
      try {
        arr = parseJson(m[1]);
      } catch {
        continue;
      }
      if (!Array.isArray(arr)) continue;
      const calls = arr.filter((c) => c && typeof c === 'object' && names.has(c.name));
      if (!calls.length) continue;
      for (const c of calls) toolCalls.push({ id: uid(), name: c.name, args: c.arguments ?? c.args ?? c.parameters ?? {} });
      clean = clean.replace(m[0], '');
    }
  }
  return { text: clean.trim(), toolCalls };
}

/** Streams the visible text, holding back a tool block (and anything that could be its start). */
class ToolBlockFilter {
  private sent = 0;
  constructor(private onText?: (delta: string) => void) {}

  push(full: string) {
    if (!this.onText) return;
    let end = full.length;
    const at = full.search(/```(tool_calls|json)/);
    if (at >= 0) end = at;
    else {
      // a fence at the very end might still become a tool block: wait for more text
      let i = full.lastIndexOf('`');
      if (i >= 0 && full.length - i <= 13) {
        while (i > 0 && full[i - 1] === '`') i--;
        const cand = full.slice(i);
        if ('```tool_calls'.startsWith(cand) || '```json'.startsWith(cand)) end = i;
      }
    }
    end = Math.max(end, this.sent);
    if (end > this.sent) {
      this.onText(full.slice(this.sent, end));
      this.sent = end;
    }
  }
}
