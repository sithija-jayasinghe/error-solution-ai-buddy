import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert';
import { AIService } from '../backend/src/ai/ollama-service.js';

describe('choosing an installed model', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });

  for (const [name, wanted, installed, expected] of [
    ['uses the wanted model', 'a-coder:0.5b', ['b:1b', 'a-coder:3b', 'a-coder:0.5b'], 'a-coder:0.5b'],
    ['uses another size of it', 'a-coder:0.5b', ['b:1b', 'a-coder:3b'], 'a-coder:3b'],
    ['does not mix up similar names', 'a:0.5b', ['a-coder:3b', 'a:7b'], 'a:7b'],
    ['falls back to any model', 'a-coder:0.5b', ['a:0.5b'], 'a:0.5b'],
    ['reads a name without a size as "latest"', 'b', ['b:1b', 'b:latest'], 'b:latest'],
    ['keeps the name when nothing is installed', 'a:1b', [], 'a:1b'],
  ]) {
    it(name, async () => {
      globalThis.fetch = async () => Response.json({ models: installed.map(name => ({ name })) });
      const service = new AIService('http://localhost:11434', wanted);
      assert.strictEqual(await service.checkConnection(), true);
      assert.strictEqual(service.model, expected);
    });
  }
});
