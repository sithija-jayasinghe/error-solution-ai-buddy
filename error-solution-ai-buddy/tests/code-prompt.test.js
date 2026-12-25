import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert';
import { buildPrompt } from '../backend/src/ai/prompt.js';
import { AIService } from '../backend/src/ai/ollama-service.js';
import { GeminiService } from '../backend/src/ai/gemini-service.js';

const code = { file: 'src/app.js', line: 2, count: 2, text: '  1 | const user = null;\n> 2 | user.name;' };

describe('code in the prompt', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });

  it('is added with its file and line, only when given', () => {
    const prompt = buildPrompt('TypeError: boom', 'javascript', code);
    for (const text of ['TypeError: boom', 'src/app.js', 'line 2', code.text]) assert.ok(prompt.includes(text), text);
    assert.doesNotMatch(buildPrompt('TypeError: boom', 'javascript'), /The code in|null/);
  });

  it('comes with what is known about the error, only when given', () => {
    const known = { what: 'A thing is missing.', why: 'It was never set.', fix: 'Set it.' };
    assert.match(buildPrompt('boom', 'javascript', code, known), /A thing is missing\. It was never set\. Set it\./);
    assert.doesNotMatch(buildPrompt('boom', 'javascript', code), /generally|undefined|null\n/);
  });

  it('is sent by both providers', async () => {
    const bodies = [];
    globalThis.fetch = async (url, { body }) => {
      bodies.push(body);
      const answer = 'WHAT: a\nWHY: b\nFIX: c';
      return new Response(JSON.stringify({ response: answer, candidates: [{ content: { parts: [{ text: answer }] } }] }));
    };
    await new AIService().explainError('boom', 'javascript', code, { what: 'Known.', why: 'b', fix: 'c' });
    await new GeminiService({ apiKey: 'k' }).explainError('boom', 'javascript', code, { what: 'Known.', why: 'b', fix: 'c' });
    assert.strictEqual(bodies.length, 2);
    for (const body of bodies) assert.ok(body.includes('user.name;') && body.includes('Known.'));
  });
});

describe('isLocal', () => {
  it('is true only when nothing leaves this computer', () => {
    assert.strictEqual(new AIService('http://localhost:11434', 'llama3.2').isLocal, true);
    assert.strictEqual(new AIService('http://192.168.1.5:11434', 'llama3.2').isLocal, false);
    for (const model of ['gpt-oss:120b-cloud', 'glm-4.6:cloud']) {
      assert.strictEqual(new AIService('http://localhost:11434', model).isLocal, false);
    }
    assert.strictEqual(new GeminiService({ apiKey: 'k' }).isLocal, false);
  });
});
