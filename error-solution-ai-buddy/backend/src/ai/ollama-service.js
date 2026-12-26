/**
 * Ollama AI Service - Handles communication with local Ollama server
 * 
 * WHY OLLAMA:
 * 1. 100% free - no API keys needed
 * 2. Runs locally - your code never leaves your machine
 * 3. Works offline - no internet required after model download
 * 4. Fast - local inference with no network latency
 * 
 * SETUP:
 * 1. Install Ollama: https://ollama.ai
 * 2. Run: ollama pull qwen2.5-coder:1.5b
 * 3. Run: ollama serve
 */

import { SYSTEM_PROMPT, buildPrompt, parseResponse } from './prompt.js';

/**
 * Pick an installed model: the wanted one, else another size of it, else any.
 * Asking for a size that is not installed would fail.
 */
function chooseModel(wanted, installed) {
  const [family, tag = 'latest'] = wanted.split(':');
  return installed.find(name => name === `${family}:${tag}`)
    ?? installed.find(name => name.split(':')[0] === family)
    ?? installed[0]
    ?? wanted;
}

export class AIService {
  constructor(baseUrl = 'http://localhost:11434', model = 'llama3.2') {
    this.baseUrl = baseUrl;
    this.model = model;
    this.timeout = 60000; // Slow computers need a while, mostly to load the model
    this.name = 'Ollama';
  }

  /**
   * Whether everything stays on this computer. Ollama can also pass requests
   * on to its own cloud, for models with names like "gpt-oss:120b-cloud".
   */
  get isLocal() {
    const isThisComputer = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(this.baseUrl).hostname);
    return isThisComputer && !/[:-]cloud$/i.test(this.model);
  }

  /**
   * Check if Ollama is running and accessible
   */
  async checkConnection() {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);
      
      const response = await fetch(`${this.baseUrl}/api/tags`, {
        method: 'GET',
        signal: controller.signal, // 3 second timeout for health check
      }).finally(() => clearTimeout(timeoutId));
      
      if (!response.ok) {
        return false;
      }

      const data = await response.json();
      
      this.model = chooseModel(this.model, (data.models || []).map(m => m.name));

      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Get explanation for an error from Ollama
   */
  async explainError(errorText, language = 'unknown', code = null) {
    const prompt = this.buildPrompt(errorText, language, code);
    
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(`${this.baseUrl}/api/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.model,
          prompt: prompt,
          system: SYSTEM_PROMPT,
          stream: false,
          options: {
            temperature: 0.1,  // Very low to prevent hallucinations
            top_p: 0.9,
            num_predict: 500, // Limit response length
          }
        }),
        signal: controller.signal,
      }).finally(() => clearTimeout(timeoutId));

      if (!response.ok) {
        let errorMsg = '';
        try {
          const errorJson = await response.json();
          errorMsg = errorJson.error || JSON.stringify(errorJson);
        } catch {
          errorMsg = await response.text();
        }

        // Check for memory error
        if (errorMsg.includes('memory')) {
          throw new Error('Not enough RAM. Try a smaller model: ollama pull qwen2.5-coder:0.5b, then add --model qwen2.5-coder:0.5b');
        }
        throw new Error(`Ollama returned ${response.status}: ${errorMsg}`);
      }

      const data = await response.json();
      
      // Check for error in response
      if (data.error) {
        throw new Error(data.error);
      }
      
      return this.parseResponse(data.response);
    } catch (error) {
      if (error.name === 'TimeoutError' || error.name === 'AbortError') {
        throw new Error('AI explanation timed out. Try a smaller model.');
      }
      throw error;
    }
  }

  /**
   * Build the prompt for the AI (shared with every provider)
   */
  buildPrompt(errorText, language, code) {
    return buildPrompt(errorText, language, code);
  }

  /**
   * Parse the AI response into structured format (shared with every provider)
   */
  parseResponse(response) {
    return parseResponse(response);
  }

  /**
   * Stream explanation (for future use - better UX for long responses)
   * Currently not used but ready for implementation
   */
  async *streamExplanation(errorText, language = 'unknown') {
    const prompt = this.buildPrompt(errorText, language);
    
    const response = await fetch(`${this.baseUrl}/api/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.model,
        prompt: prompt,
        system: SYSTEM_PROMPT,
        stream: true,
        options: {
          temperature: 0.3,
          num_predict: 500,
        }
      }),
    });

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value);
      const lines = chunk.split('\n').filter(line => line.trim());

      for (const line of lines) {
        try {
          const data = JSON.parse(line);
          if (data.response) {
            yield data.response;
          }
        } catch {
          // Ignore JSON parse errors for incomplete chunks
        }
      }
    }
  }
}
