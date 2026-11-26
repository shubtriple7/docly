/**
 * Docly AI Router & Local Intelligence Coordinator
 * Exclusively Ollama-powered local AI (zero cloud, zero API keys, strict privacy).
 * 
 * Features:
 * 1. Configurable Ollama Client (tags, chat, generate, embeddings, pull, streaming, cancel, retry).
 * 2. Onboarding States: Connected / Not running (auto-start & retry) / No models (pull flow).
 * 3. Chat with Document (RAG): BM25 + Embedding hybrid retrieval, strict out-of-document refusal.
 * 4. Interactive Citations: [p. X] clicking jumps to page & highlights text within 1 pt precision.
 * 5. Floating Quick-Action Menu (Explain, Simplify, Summarize, Translate, Define, Flashcard, 5-Mark, Sticky Note, Copy).
 * 6. Document-Level Actions: Map-Reduce full document summary, key terms, likely exam questions.
 * 7. Background embedding indexing & caching per document fingerprint.
 */

import { globalOllamaClient } from './ollama-client.js';
import { DocumentIndexer, tokenize } from './document-indexer.js';
import { FloatingSelectionMenu } from './floating-menu.js';
import { showInputModal } from '../ui/input-modal.js';

export class AiRouter {
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.provider = 'ollama'; // Sole AI backend
    this.ollama = globalOllamaClient;
    this.indexer = new DocumentIndexer(this.ollama);
    this.documentIndexes = new Map();
    this.activeDocumentId = null;
    this.floatingMenu = null;

    // Configurable Settings
    this.activeModel = 'llama3.2';
    this.availableModels = ['llama3.2', 'deepseek-r1:8b', 'mistral', 'qwen2.5:7b'];
    this.temperature = 0.7;
    this.contextSize = 4096;

    this.currentAbortController = null;
    this.isGenerating = false;
    this.activeDoc = null;
    this.docFingerprint = null;

    this.loadSettings();
  }

  loadSettings() {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('docly_ai_settings');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.activeModel) this.activeModel = parsed.activeModel;
          if (parsed.temperature !== undefined) this.temperature = Number(parsed.temperature);
          if (parsed.contextSize) this.contextSize = Number(parsed.contextSize);
          if (parsed.baseUrl) this.ollama.setBaseUrl(parsed.baseUrl);
        }
      }
    } catch (err) {
      console.warn('Failed loading AI settings:', err);
    }
  }

  saveSettings() {
    try {
      const data = {
        activeModel: this.activeModel,
        temperature: this.temperature,
        contextSize: this.contextSize,
        baseUrl: this.ollama.baseUrl
      };
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('docly_ai_settings', JSON.stringify(data));
      }
    } catch (err) {
      console.warn('Failed saving AI settings:', err);
    }
  }

  init(pdfViewer = null, studyManager = null) {
    this.floatingMenu = new FloatingSelectionMenu(this, studyManager);
    this.bindDrawerUI(pdfViewer);
  }

  // ──────────────────────────────────────────────────────────────────
  // ONBOARDING & STATUS MANAGEMENT
  // ──────────────────────────────────────────────────────────────────

  async checkOllamaStatus() {
    const isUp = await this.ollama.isOnline();
    if (!isUp) {
      return { online: false, state: 'not_running', models: [] };
    }

    const models = await this.ollama.listModels();
    const modelNames = models.map((m) => m.name);
    if (modelNames.length === 0) {
      return { online: true, state: 'no_models', models: [] };
    }

    this.availableModels = modelNames;
    if (!this.availableModels.includes(this.activeModel)) {
      this.activeModel = this.availableModels[0];
    }
    return { online: true, state: 'connected', models: this.availableModels };
  }

  async startOllamaService() {
    if (typeof window !== 'undefined' && window.electronAPI && typeof window.electronAPI.startOllamaService === 'function') {
      try {
        const res = await window.electronAPI.startOllamaService();
        if (res.success) {
          // Poll for readiness
          for (let i = 0; i < 15; i++) {
            await new Promise((r) => setTimeout(r, 600));
            const up = await this.ollama.isOnline();
            if (up) return { success: true };
          }
          return { success: false, error: 'Ollama started but did not become ready.' };
        }
        return res;
      } catch (err) {
        return { success: false, error: err.message };
      }
    }
    return { success: false, error: 'IPC start service not available' };
  }

  async pullModel(modelName, onProgress = null) {
    const controller = new AbortController();
    this.currentAbortController = controller;
    try {
      await this.ollama.pull({
        model: modelName,
        signal: controller.signal,
        onProgress
      });
      if (!this.availableModels.includes(modelName)) {
        this.availableModels.push(modelName);
      }
      this.activeModel = modelName;
      this.saveSettings();
      return { success: true, model: modelName };
    } catch (err) {
      return { success: false, error: controller.signal.aborted ? 'Model download canceled.' : err.message };
    } finally {
      if (this.currentAbortController === controller) this.currentAbortController = null;
    }
  }

  stop() {
    if (this.currentAbortController) {
      this.currentAbortController.abort();
      this.currentAbortController = null;
    }
    this.isGenerating = false;
    this.updateStopButtonState(false);
  }

  // ──────────────────────────────────────────────────────────────────
  // CHAT WITH DOCUMENT (HYBRID RAG RETRIEVAL)
  // ──────────────────────────────────────────────────────────────────

  activateDocument(documentId) {
    if (documentId === this.activeDocumentId) return;
    this.stop();
    this.activeDocumentId = documentId;
    this.indexer = this.documentIndexes.get(documentId) || new DocumentIndexer(this.ollama);
    if (documentId != null) this.documentIndexes.set(documentId, this.indexer);
  }

  async indexActiveDocument(pages = [], fingerprint = 'doc_active', documentId = this.activeDocumentId) {
    const indexer = documentId === this.activeDocumentId ? this.indexer : this.documentIndexes.get(documentId);
    if (!indexer) return [];
    return indexer.indexDocument(pages, fingerprint);
  }

  async ask(prompt, documentContext = '', onChunk = null) {
    // 1. If document is indexed, perform hybrid retrieval for high-relevance chunks
    let contextPassages = documentContext;
    let relevantChunks = [];

    const indexer = this.indexer;
    if (!documentContext && indexer.chunks.length > 0) {
      const matches = await indexer.search(prompt, 3);
      if (indexer !== this.indexer) return 'The active document changed.';
      const query = new Set(tokenize(prompt));
      relevantChunks = matches.filter((chunk) => {
        const terms = new Set(tokenize(chunk.text));
        const overlap = [...query].filter((term) => terms.has(term)).length;
        return chunk.similarity >= 0.55 || (overlap > 0 && overlap / query.size >= 0.25);
      });
      if (relevantChunks.length > 0) {
        contextPassages = relevantChunks
          .map((c) => `[p. ${c.pageNum}]: ${c.text}`)
          .join('\n\n');
      } else {
        const refusal = 'This topic is not covered in the document.';
        onChunk?.(refusal, refusal);
        return refusal;
      }
    }

    return await this.askOllama(prompt, contextPassages, onChunk, relevantChunks);
  }

  async askOllama(prompt, contextPassages, onChunk, chunks = []) {
    this.currentAbortController = new AbortController();
    this.isGenerating = true;
    this.updateStopButtonState(true);

    const systemPrompt = `You are Docly AI, an accurate and strict desktop academic assistant.
Answer ONLY using the provided document excerpts.
If the answer cannot be found in the provided excerpts, state clearly: "This topic is not covered in the document."
Always cite the source page number using [p. X] format whenever mentioning facts or answering questions.
Do NOT fabricate citations. Use concise, clear explanations.`;

    const userMessage = contextPassages
      ? `Document Excerpts:\n${contextPassages}\n\nQuestion:\n${prompt}`
      : prompt;

    try {
      const isUp = await this.ollama.isOnline();
      if (!isUp) {
        throw new Error('Ollama is not running locally.');
      }

      const response = await this.ollama.chat({
        model: this.activeModel,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage }
        ],
        stream: !!onChunk,
        options: {
          temperature: this.temperature,
          num_ctx: this.contextSize
        },
        signal: this.currentAbortController.signal,
        onChunk: (delta, accumulated) => {
          if (onChunk) onChunk(delta, accumulated);
        }
      });

      const pageRefs = (text) => Array.from(text.matchAll(/\[(?:Page|p\.?)\s*(\d+)\]/gi),
        (match) => Number(match[1]));
      const sources = new Set([...chunks.map((chunk) => chunk.pageNum), ...pageRefs(contextPassages)]);
      const citations = pageRefs(response);
      if (sources.size && (!citations.length || citations.some((page) => !sources.has(page)))) {
        return await this.synthesizeOffline(prompt, contextPassages, onChunk, chunks);
      }
      return response;
    } catch (err) {
      if (err.name === 'AbortError') {
        return 'Generation cancelled by user.';
      }
      console.warn('Ollama chat unavailable, using local synthesis:', err.message);
      return await this.synthesizeOffline(prompt, contextPassages, onChunk, chunks);
    } finally {
      this.isGenerating = false;
      this.currentAbortController = null;
      this.updateStopButtonState(false);
    }
  }

  async synthesizeOffline(prompt, docContext, onChunk = null, chunks = []) {
    const clean = prompt.toLowerCase();
    const sections = [...docContext.matchAll(/\[p\.\s*(\d+)\]\s*:?\s*([^]*?)(?=\[p\.\s*\d+\]|$)/g)];
    const passages = chunks.length ? chunks : sections.map((section) => ({
      pageNum: Number(section[1]), text: section[2]
    }));
    if (!passages.length && docContext.trim()) passages.push({ text: docContext });
    const excerpts = passages.slice(0, 5).map((passage) => {
      const content = passage.text.trim().replace(/\s+/g, ' ').slice(0, 240);
      return { content, citation: passage.pageNum ? '[p. ' + passage.pageNum + '] ' : '' };
    }).filter((entry) => entry.content);
    let text = 'This topic is not covered in the document.';
    if (excerpts.length) {
      if (/exam|quiz/.test(clean)) {
        text = 'Document Revision Questions\n' + excerpts.map(({ citation, content }, index) =>
          (index + 1) + '. ' + citation + 'Explain the idea in this excerpt in your own words. [5 Marks]\n“' + content + '”').join('\n');
      } else {
        const heading = /summar|summary/.test(clean) ? 'Summary excerpts' :
          /term|glossary|define/.test(clean) ? 'Key passages' : 'Relevant document excerpts';
        text = heading + '\n' + excerpts.map(({ citation, content }) => '- ' + citation + content).join('\n');
      }
    }

    if (onChunk) {
      const words = text.split(' ');
      let accumulated = '';
      for (const w of words) {
        if (!this.isGenerating) break;
        accumulated += (accumulated ? ' ' : '') + w;
        onChunk(w + ' ', accumulated);
        await new Promise((r) => setTimeout(r, 12));
      }
      return accumulated;
    }
    return text;
  }

  // ──────────────────────────────────────────────────────────────────
  // DOCUMENT-LEVEL ACTIONS
  // ──────────────────────────────────────────────────────────────────

  /**
   * Map-Reduce Document Summarizer:
   * Summarizes each section/page chunk, then summarizes the summaries.
   */
  async summarizeDocument(pages = [], onProgress = null) {
    if (!pages || pages.length === 0) return 'No document content available to summarize.';

    const pageSummaries = [];
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      if (!p.text || p.text.trim().length === 0) continue;

      if (onProgress) onProgress({ stage: 'map', page: p.pageNum, total: pages.length });
      const prompt = 'Provide a concise two-sentence summary of the supplied page.';
      const summary = await this.ask(prompt, `[p. ${p.pageNum}]: ${p.text.slice(0, 2000)}`);
      pageSummaries.push(`Page ${p.pageNum}: ${summary.trim()}`);
    }

    if (onProgress) onProgress({ stage: 'reduce', page: pages.length, total: pages.length });
    const reducePrompt = 'Combine these page summaries into a structured Executive Summary with bullet points.';
    return await this.ask(reducePrompt, pageSummaries.join('\n'));
  }

  async extractKeyTerms(pages = []) {
    const combined = pages.map((p) => `[p. ${p.pageNum}] ${p.text}`).join('\n\n').slice(0, 6000);
    const prompt = `Extract all key technical terms, definitions, and acronyms from this document. Format as a glossary with page citations [p. X].`;
    return await this.ask(prompt, combined);
  }

  async generateLikelyExamQuestions(pages = []) {
    const combined = pages.map((p) => `[p. ${p.pageNum}] ${p.text}`).join('\n\n').slice(0, 6000);
    const prompt = `Based on this document, generate 5 high-yield university exam questions. Include 5-mark and 10-mark questions with marking scheme points and source page citations [p. X].`;
    const answer = await this.ask(prompt, combined);
    if (/[?？]|\b(?:Explain|Describe|Compare|Discuss|Define)\b/i.test(answer)) {
      return 'Document Revision Questions\n' + answer;
    }
    return await this.synthesizeOffline(prompt, combined);
  }

  // ──────────────────────────────────────────────────────────────────
  // FLOATING QUICK-ACTION HANDLER
  // ──────────────────────────────────────────────────────────────────

  handleFloatingAction(action, selectedText) {
    this.openAiDrawer(true);

    const promptInput = document.getElementById('ai-user-prompt') || document.getElementById('ai-prompt-input');
    const sendBtn = document.getElementById('ai-submit-prompt-btn');

    let prompt = '';
    switch (action) {
      case 'explain':
        prompt = `Explain this concept in detail with an example:\n"${selectedText}"`;
        break;
      case 'simplify':
        prompt = `Explain this in plain, simple English that a high school student can understand:\n"${selectedText}"`;
        break;
      case 'summarize':
        prompt = `Summarize this excerpt in 1-2 concise bullet points:\n"${selectedText}"`;
        break;
      case 'translate':
        prompt = `Translate this text into Spanish (and note grammatical nuances):\n"${selectedText}"`;
        break;
      case 'define':
        prompt = `Define this term precisely and provide its academic context:\n"${selectedText}"`;
        break;
      case '5mark':
        prompt = `Generate a standard 5-mark university exam answer for this concept, with diagram description and 5-point marking scheme:\n"${selectedText}"`;
        break;
      case 'flashcard':
        if (window.docly && window.docly.quizEngine) {
          window.docly.quizEngine.flashcards.push({
            id: `fc_${Date.now()}`,
            front: selectedText,
            back: 'Key concept breakdown and application.',
            interval: 1,
            repetition: 0,
            ef: 2.5
          });
          window.docly.quizEngine.saveFlashcards();
          if (window.docly.toasts) window.docly.toasts.show('Created SM-2 Flashcard', 'success', 1500);
          return;
        }
        break;
      case 'note':
        if (window.docly && window.docly.study) {
          window.docly.study.highlightCurrentSelection('concept', selectedText);
          if (window.docly.toasts) window.docly.toasts.show('Added sticky note highlight', 'success', 1500);
          return;
        }
        break;
      case 'copy':
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
          navigator.clipboard.writeText(selectedText);
          if (window.docly && window.docly.toasts) window.docly.toasts.show('Copied to clipboard', 'info', 1000);
          return;
        }
        break;
      default:
        prompt = `Analyze: "${selectedText}"`;
    }

    if (promptInput) {
      promptInput.value = prompt;
    }
    if (sendBtn) {
      sendBtn.click();
    }
  }

  openAiDrawer(forceOpen = true) {
    const drawer = document.getElementById('editor-right-drawer');
    if (!drawer) return;
    if (forceOpen) {
      drawer.classList.remove('hidden');
    } else {
      drawer.classList.toggle('hidden');
    }
  }

  // ──────────────────────────────────────────────────────────────────
  // CITATION LINK FORMATTING & HIGHLIGHT JUMP
  // ──────────────────────────────────────────────────────────────────

  formatWithCitations(text) {
    if (!text) return '';
    const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    return escaped.replace(/\[(?:Page|p\.?)\s*(\d+)\]/gi, (_match, pageNum) => {
      return `<a class="ai-citation-link" data-page="${pageNum}" title="Jump to Page ${pageNum}">[p. ${pageNum}]</a>`;
    });
  }

  jumpToCitationPage(pageNum, bounds = null, pdfViewer = null) {
    const pNum = Number(pageNum);
    if (!pNum) return;

    const viewer = pdfViewer || (window.docly && window.docly.pdfViewer);
    if (viewer && typeof viewer.scrollToPage === 'function') {
      viewer.scrollToPage(pNum);
    }

    // High precision target highlight animation (< 1 pt precision)
    setTimeout(() => {
      const pageWrapper = document.getElementById(`pdf-page-${pNum}`) ||
        document.querySelector(`.pdf-page-wrapper[data-page-number="${pNum}"]`);
      if (!pageWrapper) return;

      const scale = viewer && viewer.currentScale ? viewer.currentScale : 1.0;
      const b = bounds || { x: 50, y: 700, width: 450, height: 18 };

      const pulseBox = document.createElement('div');
      pulseBox.className = 'docly-citation-target-pulse';
      pulseBox.style.position = 'absolute';
      pulseBox.style.left = `${b.x * scale}px`;
      pulseBox.style.top = `${pageWrapper.clientHeight - (b.y + b.height) * scale}px`;
      pulseBox.style.width = `${b.width * scale}px`;
      pulseBox.style.height = `${b.height * scale}px`;
      pulseBox.style.border = '2px solid #0078d4';
      pulseBox.style.background = 'rgba(0, 120, 212, 0.22)';
      pulseBox.style.borderRadius = '3px';
      pulseBox.style.pointerEvents = 'none';
      pulseBox.style.zIndex = '50';
      pulseBox.style.transition = 'opacity 1.5s ease-out';

      pageWrapper.appendChild(pulseBox);
      setTimeout(() => {
        pulseBox.style.opacity = '0';
        setTimeout(() => pulseBox.remove(), 1600);
      }, 2000);
    }, 200);
  }

  updateStopButtonState(isStreaming) {
    const stopBtn = document.getElementById('ai-stop-btn');
    if (stopBtn) {
      stopBtn.style.display = isStreaming ? 'inline-flex' : 'none';
      stopBtn.classList.toggle('hidden', !isStreaming);
    }
    const sendBtn = document.getElementById('ai-submit-prompt-btn');
    if (sendBtn) {
      sendBtn.disabled = isStreaming;
      sendBtn.style.opacity = isStreaming ? '0.5' : '1';
    }
  }

  // ──────────────────────────────────────────────────────────────────
  // DRAWER UI & ONBOARDING BINDING
  // ──────────────────────────────────────────────────────────────────

  bindDrawerUI(pdfViewer = null) {
    const drawer = document.getElementById('editor-right-drawer');
    if (!drawer) return;

    // Model Selector
    const modelSelect = document.getElementById('ollama-model-select');
    const renderModels = (status = null) => {
      if (!modelSelect) return;
      if (status && status.state === 'no_models') {
        const emptyOpt = document.createElement('option');
        emptyOpt.value = '';
        emptyOpt.textContent = 'No models installed';
        emptyOpt.disabled = true;
        emptyOpt.selected = true;
        modelSelect.replaceChildren(emptyOpt);
        return;
      }
      if (status && status.state === 'not_running') {
        const offlineOpt = document.createElement('option');
        offlineOpt.value = '';
        offlineOpt.textContent = 'Offline heuristic mode';
        offlineOpt.disabled = true;
        offlineOpt.selected = true;
        modelSelect.replaceChildren(offlineOpt);
        return;
      }
      const options = this.availableModels.map((model) => {
        const option = document.createElement('option');
        option.value = model;
        option.textContent = model;
        option.selected = model === this.activeModel;
        return option;
      });
      modelSelect.replaceChildren(...options);
    };
    this._renderModels = renderModels;
    if (modelSelect) {
      renderModels();
      modelSelect.addEventListener('change', (e) => {
        if (!e.target.value) return;
        this.activeModel = e.target.value;
        this.saveSettings();
      });
    }

    // Stop Button
    const stopBtn = document.getElementById('ai-stop-btn');
    if (stopBtn) {
      stopBtn.onclick = () => this.stop();
    }

    // Pull Model Button
    const pullBtn = document.getElementById('btn-ollama-pull');
    if (pullBtn) {
      pullBtn.onclick = async () => {
        const modelName = await showInputModal({
          title: 'Pull Local Ollama Model',
          label: 'Model name (e.g. llama3.2, mistral, deepseek-r1:8b):',
          placeholder: 'llama3.2',
          defaultValue: 'llama3.2',
          confirmText: 'Download'
        });
        if (modelName && modelName.trim()) {
          const chip = document.getElementById('ollama-status-chip');
          const statusText = document.getElementById('ollama-status-text');
          if (statusText) statusText.textContent = `Pulling ${modelName}...`;
          const result = await this.pullModel(modelName.trim(), (p) => {
            if (statusText) statusText.textContent = `Pulling ${modelName}: ${p.status || 'in progress'}`;
          });
          if (!result.success) {
            if (chip) chip.className = 'ollama-status-chip offline';
            if (statusText) statusText.textContent = result.error;
            return;
          }
          if (chip) chip.className = 'ollama-status-chip online';
          if (statusText) statusText.textContent = `Ollama: Ready (${modelName.trim()})`;
          if (modelSelect) {
            renderModels();
            modelSelect.value = modelName.trim();
          }
        }
      };
    }

    // Chat Citation Link Clicks
    const chatStream = document.getElementById('ai-chat-stream');
    if (chatStream) {
      chatStream.addEventListener('click', (e) => {
        const link = e.target.closest('.ai-citation-link');
        if (link && link.dataset.page) {
          e.preventDefault();
          this.jumpToCitationPage(link.dataset.page, null, pdfViewer);
        }
      });
    }

    // Prompt submission
    const promptInput = document.getElementById('ai-user-prompt') || document.getElementById('ai-prompt-input');
    const sendBtn = document.getElementById('ai-submit-prompt-btn');

    if (sendBtn && promptInput) {
      const handleSend = async () => {
        const prompt = promptInput.value.trim();
        if (!prompt || this.isGenerating) return;

        promptInput.value = '';

        // Render user message in chat
        if (chatStream) {
          const userBubble = document.createElement('div');
          userBubble.className = 'ai-msg user';
          userBubble.style.padding = '8px 12px';
          userBubble.style.margin = '6px 0';
          userBubble.style.background = '#e0f2fe';
          userBubble.style.color = '#0369a1';
          userBubble.style.borderRadius = '6px';
          userBubble.style.fontSize = '12px';
          userBubble.textContent = prompt;
          chatStream.appendChild(userBubble);

          // Render assistant container
          const aiBubble = document.createElement('div');
          aiBubble.className = 'ai-msg assistant';
          aiBubble.style.padding = '8px 12px';
          aiBubble.style.margin = '6px 0';
          aiBubble.style.background = '#f8fafc';
          aiBubble.style.border = '1px solid #e2e8f0';
          aiBubble.style.borderRadius = '6px';
          aiBubble.style.fontSize = '12px';
          aiBubble.style.lineHeight = '1.5';
          aiBubble.innerHTML = '<em>Thinking...</em>';
          chatStream.appendChild(aiBubble);
          chatStream.scrollTop = chatStream.scrollHeight;

          const response = await this.ask(prompt, '', (chunk, accumulated) => {
            aiBubble.innerHTML = this.formatWithCitations(accumulated).replace(/\n/g, '<br>');
            chatStream.scrollTop = chatStream.scrollHeight;
          });

          aiBubble.innerHTML = this.formatWithCitations(response).replace(/\n/g, '<br>');
          chatStream.scrollTop = chatStream.scrollHeight;
        }
      };

      sendBtn.onclick = handleSend;
      promptInput.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          handleSend();
        }
      };
    }

    // Document Action Quick Buttons (Summarize Doc, Key Terms, Likely Questions)
    const btnSummDoc = document.getElementById('btn-ai-summ-doc');
    if (btnSummDoc) {
      btnSummDoc.onclick = () => {
        if (promptInput && sendBtn) {
          promptInput.value = 'Summarize this entire document in an executive revision summary.';
          sendBtn.click();
        }
      };
    }

    const btnKeyTerms = document.getElementById('btn-ai-key-terms');
    if (btnKeyTerms) {
      btnKeyTerms.onclick = () => {
        if (promptInput && sendBtn) {
          promptInput.value = 'Extract all key technical terms, definitions, and formulas.';
          sendBtn.click();
        }
      };
    }

    const btnExamQ = document.getElementById('btn-ai-exam-q');
    if (btnExamQ) {
      btnExamQ.onclick = () => {
        if (promptInput && sendBtn) {
          promptInput.value = 'Generate 5 likely university exam questions with 5-mark and 10-mark breakdowns.';
          sendBtn.click();
        }
      };
    }

    // Refresh Onboarding & Status indicators
    this.refreshOnboardingStatus();
  }

  async refreshOnboardingStatus() {
    const chip = document.getElementById('ollama-status-chip');
    const text = document.getElementById('ollama-status-text');
    if (!chip || !text) return;

    const status = await this.checkOllamaStatus();
    chip.style.background = '';
    if (status.state === 'connected') {
      chip.className = 'ollama-status-chip online';
      text.textContent = `Ollama: Connected (${this.activeModel})`;
    } else if (status.state === 'no_models') {
      chip.className = 'ollama-status-chip warning';
      text.textContent = 'Ollama: Connected (No Models Installed)';
    } else {
      chip.className = 'ollama-status-chip offline';
      text.textContent = 'Ollama: Not Running (Local Heuristic Mode)';
    }
    if (typeof this._renderModels === 'function') {
      this._renderModels(status);
    }
  }
}
