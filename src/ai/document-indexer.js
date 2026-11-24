/**
 * Docly Document Indexer & RAG Retrieval Engine
 * Hybrid BM25 keyword search + Ollama embeddings cosine similarity.
 * Non-blocking chunking with persistent disk caching per document fingerprint.
 */

export const STOP_WORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'what', 'a', 'an', 'and', 'or', 'for', 'from',
  'in', 'of', 'to', 'with', 'by', 'how', 'why', 'it', 'this', 'that', 'these', 'those',
  'be', 'as', 'are', 'was', 'were', 'been', 'has', 'have', 'had', 'do', 'does', 'did'
]);

export function tokenize(text) {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

export function cosineSim(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export class DocumentIndexer {
  constructor(ollamaClient = null) {
    this.ollama = ollamaClient;
    this.chunks = []; // array of { id, pageNum, text, tokens, bounds, embedding }
    this.docFingerprint = null;
    this.isIndexing = false;
    this.avgDocLength = 0;
    this.idf = new Map(); // term -> idf score
  }

  /**
   * Chunks page text into ~300-word passages with 40-word overlap.
   */
  chunkText(text, pageNum, maxWords = 280, overlap = 40) {
    if (!text || !text.trim()) return [];
    const words = text.trim().split(/\s+/);
    if (words.length <= maxWords) {
      return [{
        id: `chunk_${pageNum}_0`,
        pageNum,
        text: text.trim(),
        tokens: tokenize(text),
        bounds: { x: 50, y: 700, width: 500, height: 100 }
      }];
    }

    const chunks = [];
    let start = 0;
    let chunkIdx = 0;

    while (start < words.length) {
      const slice = words.slice(start, start + maxWords);
      const chunkText = slice.join(' ');
      chunks.push({
        id: `chunk_${pageNum}_${chunkIdx++}`,
        pageNum,
        text: chunkText,
        tokens: tokenize(chunkText),
        bounds: { x: 50, y: Math.max(100, 750 - chunkIdx * 120), width: 500, height: 100 }
      });
      start += (maxWords - overlap);
    }
    return chunks;
  }

  /**
   * Indexes an entire document with background embedding generation.
   */
  async indexDocument(pagesData = [], fingerprint = 'doc_default', onProgress = null) {
    this.isIndexing = true;
    this.docFingerprint = fingerprint;
    this.chunks = [];

    // 1. Chunk pages
    for (const page of pagesData) {
      const pageChunks = this.chunkText(page.text || '', page.pageNum || 1);
      this.chunks.push(...pageChunks);
    }

    if (this.chunks.length === 0) {
      this.isIndexing = false;
      return [];
    }

    // 2. Build BM25 Statistics
    const N = this.chunks.length;
    let totalLength = 0;
    const docFreq = new Map();

    this.chunks.forEach((chunk) => {
      totalLength += chunk.tokens.length;
      const uniqueTerms = new Set(chunk.tokens);
      uniqueTerms.forEach((term) => {
        docFreq.set(term, (docFreq.get(term) || 0) + 1);
      });
    });

    this.avgDocLength = totalLength / N || 1;
    this.idf.clear();

    docFreq.forEach((freq, term) => {
      // Standard BM25 IDF formulation
      const idfVal = Math.log(1 + (N - freq + 0.5) / (freq + 0.5));
      this.idf.set(term, Math.max(0.1, idfVal));
    });

    // 3. Check persistent embedding cache in memory and Electron userData
    if (!DocumentIndexer.globalMemoryCache) DocumentIndexer.globalMemoryCache = new Map();
    let cachedEmbeddings = DocumentIndexer.globalMemoryCache.get(fingerprint);

    if (!cachedEmbeddings && typeof window !== 'undefined' && window.electronAPI && typeof window.electronAPI.getEmbeddings === 'function') {
      try {
        cachedEmbeddings = await window.electronAPI.getEmbeddings(fingerprint);
      } catch (err) {
        console.warn('Failed loading cached embeddings:', err);
      }
    }

    if (cachedEmbeddings && Array.isArray(cachedEmbeddings) && cachedEmbeddings.length === this.chunks.length) {
      this.chunks.forEach((chunk, idx) => {
        chunk.embedding = cachedEmbeddings[idx];
      });
      this.isIndexing = false;
      if (onProgress) onProgress({ completed: N, total: N, cached: true });
      return this.chunks;
    }

    // 4. Generate embeddings (non-blocking with microtask yields)
    const embeddingList = [];
    const model = (this.ollama && this.ollama.activeModel) || 'llama3.2';

    for (let i = 0; i < N; i++) {
      const chunk = this.chunks[i];
      let vec = null;

      if (this.ollama) {
        try {
          vec = await this.ollama.embeddings({ model, prompt: chunk.text });
        } catch {}
      }

      // Fast deterministic vector fallback if Ollama embedding is not ready
      if (!vec) {
        vec = this.computeFastTermVector(chunk.tokens);
      }

      chunk.embedding = vec;
      embeddingList.push(vec);

      if (onProgress) {
        onProgress({ completed: i + 1, total: N, cached: false });
      }

      // Yield event loop to preserve 60fps UI responsiveness
      if (i % 3 === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    // 5. Persist to cache (memory and disk)
    if (!DocumentIndexer.globalMemoryCache) DocumentIndexer.globalMemoryCache = new Map();
    DocumentIndexer.globalMemoryCache.set(fingerprint, embeddingList);

    if (typeof window !== 'undefined' && window.electronAPI && typeof window.electronAPI.saveEmbeddings === 'function') {
      try {
        await window.electronAPI.saveEmbeddings(fingerprint, embeddingList);
      } catch (err) {
        console.warn('Failed caching embeddings to disk:', err);
      }
    }

    this.isIndexing = false;
    return this.chunks;
  }

  computeFastTermVector(tokens, dim = 64) {
    const vec = new Float32Array(dim);
    tokens.forEach((t) => {
      let hash = 0;
      for (let j = 0; j < t.length; j++) {
        hash = (hash * 31 + t.charCodeAt(j)) | 0;
      }
      const idx = Math.abs(hash) % dim;
      vec[idx] += 1.0;
    });
    // L2 normalize
    let sumSq = 0;
    for (let i = 0; i < dim; i++) sumSq += vec[i] * vec[i];
    const norm = Math.sqrt(sumSq) || 1;
    for (let i = 0; i < dim; i++) vec[i] /= norm;
    return Array.from(vec);
  }

  computeBm25Score(queryTokens, chunk, k1 = 1.2, b = 0.75) {
    const docLen = chunk.tokens.length;
    const lenNorm = 1 - b + b * (docLen / this.avgDocLength);

    // Compute token frequencies in chunk
    const tfMap = new Map();
    chunk.tokens.forEach((t) => tfMap.set(t, (tfMap.get(t) || 0) + 1));

    let score = 0;
    queryTokens.forEach((term) => {
      if (tfMap.has(term)) {
        const tf = tfMap.get(term);
        const idf = this.idf.get(term) || 0.5;
        const num = tf * (k1 + 1);
        const denom = tf + k1 * lenNorm;
        score += idf * (num / denom);
      }
    });

    return score;
  }

  /**
   * Performs hybrid BM25 + embedding retrieval.
   */
  async search(query, topK = 4) {
    if (!query || this.chunks.length === 0) return [];

    const queryTokens = tokenize(query);
    let queryEmbedding = null;

    if (this.ollama) {
      try {
        queryEmbedding = await this.ollama.embeddings({
          model: this.ollama.activeModel || 'llama3.2',
          prompt: query
        });
      } catch {}
    }

    if (!queryEmbedding) {
      queryEmbedding = this.computeFastTermVector(queryTokens);
    }

    // 1. Calculate raw BM25 scores and embedding similarities
    let maxBm25 = 0;
    const scored = this.chunks.map((chunk) => {
      const bm25 = this.computeBm25Score(queryTokens, chunk);
      if (bm25 > maxBm25) maxBm25 = bm25;
      const sim = cosineSim(queryEmbedding, chunk.embedding);
      return { chunk, bm25, sim };
    });

    // 2. Combine normalized BM25 (50%) + Embedding Similarity (50%)
    const results = scored.map(({ chunk, bm25, sim }) => {
      const normBm25 = maxBm25 > 0 ? (bm25 / maxBm25) : 0;
      const hybridScore = 0.5 * normBm25 + 0.5 * Math.max(0, sim);
      return {
        id: chunk.id,
        pageNum: chunk.pageNum,
        text: chunk.text,
        bounds: chunk.bounds,
        score: Number(hybridScore.toFixed(4)),
        bm25Score: Number(normBm25.toFixed(4)),
        similarity: Number(sim.toFixed(4))
      };
    });

    results.sort((a, b) => b.score - a.score);
    return results.slice(0, topK);
  }
}
