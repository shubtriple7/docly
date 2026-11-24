/**
 * Docly Ollama Client (Local AI Engine)
 * Strictly local inference via Ollama HTTP API (http://127.0.0.1:11434).
 * Completely zero cloud dependencies, zero external APIs, zero telemetry.
 */

export class OllamaClient {
  constructor(baseUrl = 'http://127.0.0.1:11434') {
    this.setBaseUrl(baseUrl);
    this.timeoutMs = 30000;
    this.maxRetries = 2;
  }

  setBaseUrl(url) {
    const endpoint = new URL(url);
    if (endpoint.protocol !== 'http:' ||
        !['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname) ||
        endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
      throw new Error('Ollama must use an HTTP loopback endpoint');
    }
    this.baseUrl = endpoint.href.replace(/\/+$/, '');
  }

  async isOnline() {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2000);
      const res = await fetch(`${this.baseUrl}/api/tags`, {
        method: 'GET',
        signal: ctrl.signal
      });
      clearTimeout(timer);
      return res.ok;
    } catch {
      return false;
    }
  }

  async listModels() {
    try {
      const res = await fetch(`${this.baseUrl}/api/tags`, { method: 'GET' });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
      const data = await res.json();
      return (data.models || []).map((m) => ({
        name: m.name,
        size: m.size || 0,
        modifiedAt: m.modified_at || '',
        digest: m.digest || ''
      }));
    } catch (err) {
      console.warn('Failed listing Ollama models:', err.message);
      return [];
    }
  }

  async chat({
    model,
    messages = [],
    stream = false,
    options = {},
    signal = null,
    onChunk = null
  }) {
    const url = `${this.baseUrl}/api/chat`;
    const body = {
      model,
      messages,
      stream,
      options: {
        temperature: options.temperature !== undefined ? options.temperature : 0.7,
        num_ctx: options.num_ctx || 4096,
        ...options
      }
    };

    const ctrl = new AbortController();
    if (signal) {
      if (signal.aborted) {
        ctrl.abort();
      } else {
        signal.addEventListener('abort', () => ctrl.abort());
      }
    }

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });

      if (!res.ok) {
        throw new Error(`Ollama chat error ${res.status}: ${res.statusText}`);
      }

      if (stream && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let fullContent = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunkStr = decoder.decode(value, { stream: true });
          const lines = chunkStr.split('\n').filter(Boolean);

          for (const line of lines) {
            try {
              const data = JSON.parse(line);
              if (data.message && data.message.content) {
                const delta = data.message.content;
                fullContent += delta;
                if (onChunk) onChunk(delta, fullContent);
              }
            } catch {}
          }
        }
        return fullContent;
      } else {
        const data = await res.json();
        return (data.message && data.message.content) || '';
      }
    } catch (err) {
      if (err.name === 'AbortError' || (signal && signal.aborted)) {
        const abortErr = new Error('Request was aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      throw err;
    }
  }

  async generate({
    model,
    prompt,
    system = '',
    stream = false,
    options = {},
    signal = null,
    onChunk = null
  }) {
    const url = `${this.baseUrl}/api/generate`;
    const body = {
      model,
      prompt,
      system,
      stream,
      options: {
        temperature: options.temperature !== undefined ? options.temperature : 0.7,
        num_ctx: options.num_ctx || 4096,
        ...options
      }
    };

    const ctrl = new AbortController();
    if (signal) {
      if (signal.aborted) {
        ctrl.abort();
      } else {
        signal.addEventListener('abort', () => ctrl.abort());
      }
    }

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });

      if (!res.ok) {
        throw new Error(`Ollama generate error ${res.status}: ${res.statusText}`);
      }

      if (stream && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let fullContent = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunkStr = decoder.decode(value, { stream: true });
          const lines = chunkStr.split('\n').filter(Boolean);

          for (const line of lines) {
            try {
              const data = JSON.parse(line);
              if (data.response) {
                const delta = data.response;
                fullContent += delta;
                if (onChunk) onChunk(delta, fullContent);
              }
            } catch {}
          }
        }
        return fullContent;
      } else {
        const data = await res.json();
        return data.response || '';
      }
    } catch (err) {
      if (err.name === 'AbortError' || (signal && signal.aborted)) {
        const abortErr = new Error('Request was aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      throw err;
    }
  }

  async embeddings({ model, prompt, signal = null }) {
    const url = `${this.baseUrl}/api/embeddings`;
    const ctrl = new AbortController();
    if (signal) signal.addEventListener('abort', () => ctrl.abort());

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, prompt }),
        signal: ctrl.signal
      });

      if (!res.ok) return null;
      const data = await res.json();
      return Array.isArray(data.embedding) ? data.embedding : null;
    } catch (err) {
      console.warn('Embeddings request error:', err.message);
      return null;
    }
  }

  async pull({ model, signal = null, onProgress = null }) {
    const url = `${this.baseUrl}/api/pull`;
    const ctrl = new AbortController();
    if (signal) signal.addEventListener('abort', () => ctrl.abort());

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: model, stream: true }),
      signal: ctrl.signal
    });

    if (!res.ok) {
      throw new Error(`Pull failed ${res.status}: ${res.statusText}`);
    }

    if (res.body && onProgress) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunkStr = decoder.decode(value, { stream: true });
        const lines = chunkStr.split('\n').filter(Boolean);

        for (const line of lines) {
          try {
            const data = JSON.parse(line);
            onProgress(data);
          } catch {}
        }
      }
    }
    return { success: true, model };
  }
}

export const globalOllamaClient = new OllamaClient();
