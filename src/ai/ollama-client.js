async function* jsonLines(body) {
  if (!body) return;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      pending += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = pending.split('\n');
      pending = done ? '' : lines.pop();
      if (pending.length > 8 * 1024 * 1024) throw new Error('Ollama record is too large');
      for (const line of lines) {
        if (!line.trim()) continue;
        const record = JSON.parse(line);
        if (record.error) throw new Error(record.error);
        yield record;
      }
      if (done) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export class OllamaClient {
  constructor(baseUrl = 'http://127.0.0.1:11434') {
    this.cpuModels = new Set();
    this.setBaseUrl(baseUrl);
    this.timeoutMs = 30000;
  }

  setBaseUrl(url) {
    const endpoint = new URL(url);
    if (endpoint.protocol !== 'http:' ||
        !['localhost', '127.0.0.1'].includes(endpoint.hostname) ||
        endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
      throw new Error('Ollama must use an HTTP loopback endpoint');
    }
    this.baseUrl = endpoint.href.replace(/\/+$/, '');
    this.cpuModels.clear();
  }

  async request(endpoint, body, signal, timeout = this.timeoutMs) {
    const deadline = AbortSignal.timeout(timeout);
    const options = {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline
    };
    if (body) {
      options.headers = { 'Content-Type': 'application/json' };
      options.body = JSON.stringify(body);
    }
    let url = this.baseUrl + endpoint;
    if (globalThis.location?.protocol === 'file:' && globalThis.electronAPI) {
      const local = new URL(this.baseUrl);
      url = 'docly-ollama://' + local.hostname + endpoint + '?port=' + (local.port || '80');
    }
    const response = await fetch(url, options);
    if (!response.ok) throw new Error('Ollama ' + endpoint + ' returned HTTP ' + response.status);
    return response;
  }

  async isOnline() {
    try {
      await this.request('/api/tags', null, null, 2000);
      return true;
    } catch {
      return false;
    }
  }

  async listModels() {
    try {
      const response = await this.request('/api/tags');
      const data = await response.json();
      return (data.models || []).map((model) => ({
        name: model.name,
        size: model.size || 0,
        modifiedAt: model.modified_at || '',
        digest: model.digest || ''
      }));
    } catch (error) {
      console.warn('Failed listing Ollama models:', error.message);
      return [];
    }
  }

  async output(endpoint, body, signal, onChunk, getText) {
    let started = false;
    const read = async (payload, timeout) => {
      const response = await this.request(endpoint, payload, signal, timeout);
      if (!payload.stream || !response.body) return getText(await response.json()) || '';
      let content = '';
      for await (const record of jsonLines(response.body)) {
        const delta = getText(record);
        if (delta) {
          started = true;
          content += delta;
          onChunk?.(delta, content);
        }
      }
      return content;
    };
    const cpuPayload = { ...body, options: { ...body.options, num_gpu: 0 } };
    const cpuTimeout = Math.max(45000, this.timeoutMs);
    if (this.cpuModels.has(body.model) && body.options?.num_gpu === undefined) {
      return read(cpuPayload, cpuTimeout);
    }
    try {
      return await read(body, this.timeoutMs);
    } catch (error) {
      if (error.name !== 'TimeoutError' || started || signal?.aborted || body.options?.num_gpu !== undefined) throw error;
      const result = await read(cpuPayload, cpuTimeout);
      if (result) this.cpuModels.add(body.model);
      return result;
    }
  }

  chat({ model, messages = [], stream = false, options = {}, signal = null, onChunk = null }) {
    return this.output('/api/chat', { model, messages, stream, options: { temperature: 0.7, num_ctx: 4096, ...options } },
      signal, onChunk, (data) => data.message?.content);
  }

  generate({ model, prompt, system = '', stream = false, options = {}, signal = null, onChunk = null }) {
    return this.output('/api/generate', { model, prompt, system, stream, options: { temperature: 0.7, num_ctx: 4096, ...options } },
      signal, onChunk, (data) => data.response);
  }

  async embeddings({ model, prompt, signal = null }) {
    try {
      const response = await this.request('/api/embeddings', { model, prompt }, signal);
      const data = await response.json();
      return Array.isArray(data.embedding) ? data.embedding : null;
    } catch (error) {
      if (!signal?.aborted) console.warn('Embeddings request error:', error.message);
      return null;
    }
  }

  async pull({ model, signal = null, onProgress = null }) {
    const response = await this.request('/api/pull', { name: model, stream: true }, signal, 15 * 60 * 1000);
    let completed = false;
    for await (const record of jsonLines(response.body)) {
      if (record.status === 'success') completed = true;
      onProgress?.(record);
    }
    if (!completed) throw new Error('Ollama ended the download before confirming success.');
    return { success: true, model };
  }
}

export const globalOllamaClient = new OllamaClient();
