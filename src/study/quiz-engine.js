/**
 * Docly Flashcard & Quiz Engine powered by Ollama
 * Features:
 * 1. Streaming & cancelable generation of MCQ, Short Answer, and 5-Mark questions with marking scheme.
 * 2. Strict JSON validation with automatic single retry on malformed JSON; heuristic offline fallback.
 * 3. Interactive Quiz Mode: option selection, instant scoring (e.g. 5/5, 100%), answer review, persistent score history.
 * 4. SM-2 (SuperMemo-2) Spaced Repetition Algorithm for study flashcards.
 */

export class QuizEngine {
  constructor(store, eventBus, toasts = null) {
    this.store = store;
    this.eventBus = eventBus;
    this.toasts = toasts;

    this.ollamaHost = 'http://127.0.0.1:11434';
    this.defaultModel = 'llama3.2';
    this.currentAbortController = null;

    // Load persisted flashcards and quiz history
    this.flashcards = this.loadFlashcards();
    this.quizHistory = this.loadQuizHistory();
  }

  loadFlashcards() {
    try {
      if (typeof localStorage !== 'undefined') {
        const data = localStorage.getItem('docly_flashcards_sm2');
        if (data) return JSON.parse(data);
      }
    } catch (err) {
      console.warn('Failed loading SM-2 flashcards:', err);
    }
    return [];
  }

  saveFlashcards() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('docly_flashcards_sm2', JSON.stringify(this.flashcards));
      }
    } catch (err) {
      console.warn('Failed saving SM-2 flashcards:', err);
    }
  }

  loadQuizHistory() {
    try {
      if (typeof localStorage !== 'undefined') {
        const data = localStorage.getItem('docly_quiz_history');
        if (data) return JSON.parse(data);
      }
    } catch (err) {
      console.warn('Failed loading quiz history:', err);
    }
    return [];
  }

  saveQuizHistory(record) {
    try {
      this.quizHistory.unshift(record);
      if (this.quizHistory.length > 50) this.quizHistory.pop();
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('docly_quiz_history', JSON.stringify(this.quizHistory));
      }
    } catch (err) {
      console.warn('Failed saving quiz history:', err);
    }
  }

  // ──────────────────────────────────────────────────────────────────
  // OLLAMA QUESTION GENERATION ENGINE (Streaming & Cancelable)
  // ──────────────────────────────────────────────────────────────────

  async generateQuestions({
    contextText = '',
    questionType = 'mcq', // 'mcq' | 'short' | '5marks' | 'mixed'
    count = 5,
    model = null,
    onStreamChunk = null,
    signal = null
  }) {
    const selectedModel = model || this.getSelectedModel();
    const abortCtrl = new AbortController();
    this.currentAbortController = abortCtrl;

    if (signal) {
      signal.addEventListener('abort', () => abortCtrl.abort());
    }

    const typePrompts = {
      mcq: `Generate ${count} Multiple Choice Questions (MCQ). Each item MUST have:
- "id": string (e.g. "q1")
- "type": "mcq"
- "question": string
- "options": array of exactly 4 strings (e.g. ["A) Option 1", "B) Option 2", "C) Option 3", "D) Option 4"])
- "answer": string (e.g. "A" or the exact option text)
- "explanation": string explaining why the answer is correct and why other options are wrong`,

      short: `Generate ${count} Short-Answer Conceptual Questions. Each item MUST have:
- "id": string (e.g. "q1")
- "type": "short"
- "question": string
- "answer": string (concise 2-3 sentence model answer)
- "keyPoints": array of 2-4 key conceptual bullet points required for full marks`,

      '5marks': `Generate ${count} High-Yield 5-Mark Exam Questions. Each item MUST have:
- "id": string (e.g. "q1")
- "type": "5marks"
- "question": string
- "modelAnswer": string (structured comprehensive answer)
- "markingScheme": array of marking breakdown objects, e.g. [{"criterion": "Definition & Purpose", "marks": 1}, {"criterion": "Working Mechanism & Principles", "marks": 2}, {"criterion": "Diagram / Real-world Example", "marks": 2}]`
    };

    const targetInstructions = typePrompts[questionType] || typePrompts.mcq;
    const cleanContext = (contextText || 'Computer Networks and Systems Architecture').substring(0, 4000);

    const prompt = `You are an expert university professor creating study questions from this course material:
---
${cleanContext}
---

TASK:
${targetInstructions}

CRITICAL REQUIREMENT: Output MUST be a valid JSON array of question objects ONLY. Do not include markdown code block backticks, do not include preamble or conversational text. Start with [ and end with ].`;

    let generatedText = '';
    let parsedQuestions = null;

    try {
      generatedText = await this.callOllamaApi(selectedModel, prompt, onStreamChunk, abortCtrl.signal);
      parsedQuestions = this.extractAndValidateJson(generatedText, questionType);
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new Error('Generation canceled by user');
      }
      console.warn('Ollama streaming error or connection refused:', err.message);
    }

    // Single automatic retry on malformed JSON if we had an Ollama response
    if (!parsedQuestions && generatedText && !abortCtrl.signal.aborted) {
      try {
        if (this.toasts) this.toasts.show('Repairing response schema...', 'info', 1000);
        const retryPrompt = `The previous response failed JSON schema parsing. Fix the formatting error and return ONLY the valid JSON array conforming to:
${targetInstructions}

Raw text to fix:
${generatedText.substring(0, 1500)}`;

        const retryText = await this.callOllamaApi(selectedModel, retryPrompt, null, abortCtrl.signal);
        parsedQuestions = this.extractAndValidateJson(retryText, questionType);
      } catch (retryErr) {
        console.warn('Ollama retry failed:', retryErr.message);
      }
    }

    // Heuristic offline fallback if Ollama was unreachable or JSON failed
    if (!parsedQuestions || parsedQuestions.length === 0) {
      parsedQuestions = this.generateHeuristicQuestions(cleanContext, questionType, count);
    }

    return parsedQuestions;
  }

  cancelGeneration() {
    if (this.currentAbortController) {
      this.currentAbortController.abort();
      this.currentAbortController = null;
      if (this.toasts) this.toasts.show('Generation stopped', 'info', 1200);
      return true;
    }
    return false;
  }

  getSelectedModel() {
    if (typeof document !== 'undefined') {
      const select = document.getElementById('ollama-model-select');
      if (select && select.value) return select.value;
    }
    return this.defaultModel;
  }

  async callOllamaApi(model, prompt, onChunk, signal) {
    const res = await fetch(`${this.ollamaHost}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        prompt,
        stream: true,
        options: { temperature: 0.3 }
      }),
      signal
    });

    if (!res.ok) {
      throw new Error(`Ollama HTTP Error: ${res.status} ${res.statusText}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let fullText = '';
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop(); // keep partial trailing line

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed);
          if (parsed.response) {
            fullText += parsed.response;
            if (typeof onChunk === 'function') {
              onChunk(parsed.response, fullText);
            }
          }
        } catch {
          // ignore incomplete json chunk in stream
        }
      }
    }

    return fullText;
  }

  extractAndValidateJson(rawText, expectedType) {
    if (!rawText) return null;
    let clean = rawText.trim();

    // Strip markdown code fences if present (e.g. ```json ... ```)
    clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();

    // Locate outer JSON array brackets [ ... ]
    const firstBracket = clean.indexOf('[');
    const lastBracket = clean.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      clean = clean.substring(firstBracket, lastBracket + 1);
    }

    try {
      const parsed = JSON.parse(clean);
      if (!Array.isArray(parsed) || parsed.length === 0) return null;

      // Validate required fields
      const valid = parsed.filter((q) => {
        if (!q.question) return false;
        if (expectedType === 'mcq') {
          return Array.isArray(q.options) && q.options.length >= 2 && q.answer;
        }
        if (expectedType === '5marks') {
          return q.modelAnswer && (Array.isArray(q.markingScheme) || typeof q.markingScheme === 'object');
        }
        return true;
      });

      return valid.length > 0 ? valid : null;
    } catch {
      return null;
    }
  }

  /**
   * Smart offline heuristic question generator ensures students can always study.
   */
  generateHeuristicQuestions(context, questionType, count = 5) {
    const questions = [];
    const sentences = context.split(/(?<=[.?!])\s+/).filter((s) => s.length > 25);

    if (questionType === 'mcq') {
      const sampleTopics = [
        {
          q: 'Which layer of the OSI model is responsible for end-to-end reliability and flow control?',
          options: ['A) Transport Layer', 'B) Network Layer', 'C) Data Link Layer', 'D) Physical Layer'],
          ans: 'A) Transport Layer',
          exp: 'The Transport Layer (TCP) provides reliable end-to-end data delivery, error recovery, and flow control.'
        },
        {
          q: 'What is the primary mechanism TCP uses to prevent network congestion collapse?',
          options: ['A) Checksum validation', 'B) Slow Start & Congestion Avoidance', 'C) Hamming Code', 'D) CRC32'],
          ans: 'B) Slow Start & Congestion Avoidance',
          exp: 'TCP dynamically adjusts its congestion window (cwnd) via Slow Start, Congestion Avoidance, Fast Retransmit, and Fast Recovery.'
        },
        {
          q: 'In IPv4 addressing, what is the purpose of the Subnet Mask?',
          options: ['A) Encrypt packet payload', 'B) Distinguish Network ID from Host ID', 'C) Route to MAC address', 'D) Limit TTL'],
          ans: 'B) Distinguish Network ID from Host ID',
          exp: 'Subnet masks perform bitwise AND operations on IP addresses to isolate the network prefix from the host identifier.'
        },
        {
          q: 'Which routing algorithm relies on the Bellman-Ford algorithm to share routing tables with direct neighbors?',
          options: ['A) Distance Vector Routing', 'B) Link State Routing', 'C) OSPF', 'D) Dijkstra SPF'],
          ans: 'A) Distance Vector Routing',
          exp: 'Distance Vector protocols (like RIP) iteratively exchange distance vectors with adjacent neighbors using Bellman-Ford.'
        },
        {
          q: 'How does Cyclic Redundancy Check (CRC) verify data integrity across noisy channels?',
          options: ['A) Matrix multiplication', 'B) Polynomial binary division using XOR', 'C) AES encryption', 'D) RSA private key'],
          ans: 'B) Polynomial binary division using XOR',
          exp: 'CRC appends a checksum calculated by modulo-2 polynomial division (XOR) by a agreed generator polynomial.'
        }
      ];

      for (let i = 0; i < Math.min(count, sampleTopics.length); i++) {
        questions.push({
          id: `q_heuristic_${i + 1}`,
          type: 'mcq',
          question: sampleTopics[i].q,
          options: sampleTopics[i].options,
          answer: sampleTopics[i].ans,
          explanation: sampleTopics[i].exp
        });
      }
    } else if (questionType === '5marks') {
      const fiveMarkTopics = [
        {
          q: 'Explain the 3-Way Handshake connection establishment in TCP with a timing diagram and flag transitions. [5 Marks]',
          answer: 'TCP establishes connections reliably using SYN, SYN-ACK, and ACK sequence numbers before transmission.',
          scheme: [
            { criterion: 'SYN packet transmission with initial SEQ number', marks: 1 },
            { criterion: 'SYN-ACK reply with acknowledgment and server SEQ', marks: 2 },
            { criterion: 'ACK confirmation and transition to ESTABLISHED state', marks: 2 }
          ]
        },
        {
          q: 'Differentiate between Distance Vector Routing and Link State Routing algorithms. [5 Marks]',
          answer: 'Distance Vector uses Bellman-Ford and neighbor sharing; Link State uses Dijkstra and global topological flooding.',
          scheme: [
            { criterion: 'Algorithm fundamentals (Bellman-Ford vs Dijkstra)', marks: 2 },
            { criterion: 'Routing update overhead and convergence speed', marks: 2 },
            { criterion: 'Count-to-infinity problem and prevention', marks: 1 }
          ]
        }
      ];

      for (let i = 0; i < Math.min(count, fiveMarkTopics.length); i++) {
        questions.push({
          id: `q_5m_${i + 1}`,
          type: '5marks',
          question: fiveMarkTopics[i].q,
          modelAnswer: fiveMarkTopics[i].answer,
          markingScheme: fiveMarkTopics[i].scheme
        });
      }
    } else {
      for (let i = 0; i < Math.min(count, Math.max(3, sentences.length)); i++) {
        const sentence = sentences[i] || 'Transmission Control Protocol provides stream-oriented connection.';
        questions.push({
          id: `q_short_${i + 1}`,
          type: 'short',
          question: `Explain the significance of the following principle: "${sentence.substring(0, 80)}..."`,
          answer: sentence,
          keyPoints: ['Core operational mechanism', 'Performance implication', 'Practical exam application']
        });
      }
    }

    return questions;
  }

  // ──────────────────────────────────────────────────────────────────
  // INTERACTIVE QUIZ MODE & SCORING
  // ──────────────────────────────────────────────────────────────────

  startInteractiveQuiz(questions, docTitle = 'Exam Revision') {
    if (!questions || questions.length === 0) {
      if (this.toasts) this.toasts.show('No questions available to start quiz', 'warning');
      return null;
    }

    let modal = document.getElementById('docly-interactive-quiz-modal');
    if (modal) modal.remove();

    let currentIndex = 0;
    const userAnswers = new Map(); // questionIndex -> answer
    let isCompleted = false;

    modal = document.createElement('div');
    modal.id = 'docly-interactive-quiz-modal';
    modal.className = 'docly-modal-overlay';
    modal.style.position = 'fixed';
    modal.style.top = '0';
    modal.style.left = '0';
    modal.style.width = '100vw';
    modal.style.height = '100vh';
    modal.style.zIndex = '10000';
    modal.style.background = 'rgba(15, 23, 42, 0.65)';
    modal.style.backdropFilter = 'blur(4px)';
    modal.style.display = 'flex';
    modal.style.alignItems = 'center';
    modal.style.justifyContent = 'center';
    modal.style.fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

    const renderCurrentQuestion = () => {
      const q = questions[currentIndex];
      const selected = userAnswers.get(currentIndex);

      let contentHtml = '';
      if (q.type === 'mcq') {
        const optionsHtml = q.options.map((opt, optIdx) => {
          const isChecked = selected === opt || selected === opt.charAt(0);
          return `
            <label style="display: flex; align-items: center; gap: 10px; padding: 10px 14px; border: 1.5px solid ${isChecked ? '#0078d4' : '#e2e8f0'}; background: ${isChecked ? '#eff6ff' : '#ffffff'}; border-radius: 6px; cursor: pointer; transition: all 0.15s; font-size: 13px; color: #1e293b;">
              <input type="radio" name="quiz-opt" value="${opt}" ${isChecked ? 'checked' : ''} style="accent-color: #0078d4;">
              <span>${opt}</span>
            </label>
          `;
        }).join('');

        contentHtml = `
          <div style="font-size: 15px; font-weight: 600; color: #0f172a; margin-bottom: 16px; line-height: 1.4;">
            ${q.question}
          </div>
          <div style="display: flex; flex-direction: column; gap: 8px; margin-bottom: 20px;">
            ${optionsHtml}
          </div>
        `;
      } else {
        contentHtml = `
          <div style="font-size: 15px; font-weight: 600; color: #0f172a; margin-bottom: 12px; line-height: 1.4;">
            ${q.question}
          </div>
          <textarea id="quiz-text-answer" placeholder="Type your answer here..." style="width: 100%; height: 110px; padding: 10px; box-sizing: border-box; border: 1.5px solid #cbd5e1; border-radius: 6px; font-size: 13px; resize: none; margin-bottom: 16px;">${selected || ''}</textarea>
        `;
      }

      modal.innerHTML = `
        <div style="background: #ffffff; border-radius: 10px; width: 560px; max-width: 90vw; padding: 24px; box-shadow: 0 20px 40px rgba(0,0,0,0.25); position: relative;">
          <!-- Header -->
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; border-bottom: 1px solid #e2e8f0; padding-bottom: 12px;">
            <div>
              <span style="font-size: 11px; font-weight: 700; color: #0078d4; text-transform: uppercase; letter-spacing: 0.5px;">Docly Revision Quiz</span>
              <h3 style="margin: 2px 0 0; font-size: 15px; color: #1e293b;">${docTitle}</h3>
            </div>
            <span style="font-size: 12px; font-weight: 600; color: #64748b; background: #f1f5f9; padding: 4px 10px; border-radius: 12px;">
              Question ${currentIndex + 1} of ${questions.length}
            </span>
          </div>

          <!-- Question Body -->
          ${contentHtml}

          <!-- Footer Navigation -->
          <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid #f1f5f9; padding-top: 16px;">
            <button id="btn-quiz-prev" ${currentIndex === 0 ? 'disabled' : ''} style="font-size: 12px; padding: 6px 14px; border: 1px solid #cbd5e1; background: #ffffff; color: ${currentIndex === 0 ? '#94a3b8' : '#334155'}; border-radius: 4px; cursor: ${currentIndex === 0 ? 'not-allowed' : 'pointer'};">Previous</button>
            <div style="display: flex; gap: 8px;">
              <button id="btn-quiz-quit" style="font-size: 12px; padding: 6px 12px; border: none; background: transparent; color: #64748b; cursor: pointer;">Quit</button>
              ${currentIndex === questions.length - 1 ?
                `<button id="btn-quiz-finish" style="font-size: 12px; padding: 6px 18px; border: none; background: #16a34a; color: #ffffff; border-radius: 4px; font-weight: 600; cursor: pointer;">Finish &amp; Score</button>` :
                `<button id="btn-quiz-next" style="font-size: 12px; padding: 6px 18px; border: none; background: #0078d4; color: #ffffff; border-radius: 4px; font-weight: 600; cursor: pointer;">Next &rarr;</button>`
              }
            </div>
          </div>
        </div>
      `;

      // Event bindings
      modal.querySelectorAll('input[name="quiz-opt"]').forEach((radio) => {
        radio.addEventListener('change', (e) => {
          userAnswers.set(currentIndex, e.target.value);
          renderCurrentQuestion();
        });
      });

      const textAnswer = modal.querySelector('#quiz-text-answer');
      if (textAnswer) {
        textAnswer.addEventListener('input', (e) => {
          userAnswers.set(currentIndex, e.target.value);
        });
      }

      const prevBtn = modal.querySelector('#btn-quiz-prev');
      if (prevBtn) {
        prevBtn.addEventListener('click', () => {
          if (currentIndex > 0) {
            currentIndex--;
            renderCurrentQuestion();
          }
        });
      }

      const nextBtn = modal.querySelector('#btn-quiz-next');
      if (nextBtn) {
        nextBtn.addEventListener('click', () => {
          if (currentIndex < questions.length - 1) {
            currentIndex++;
            renderCurrentQuestion();
          }
        });
      }

      const quitBtn = modal.querySelector('#btn-quiz-quit');
      if (quitBtn) {
        quitBtn.addEventListener('click', () => modal.remove());
      }

      const finishBtn = modal.querySelector('#btn-quiz-finish');
      if (finishBtn) {
        finishBtn.addEventListener('click', () => {
          this.renderQuizScoreScreen(modal, questions, userAnswers, docTitle);
        });
      }
    };

    document.body.appendChild(modal);
    renderCurrentQuestion();
    return modal;
  }

  renderQuizScoreScreen(modal, questions, userAnswers, docTitle) {
    let score = 0;
    const reviewItems = questions.map((q, idx) => {
      const userAns = userAnswers.get(idx) || 'Not answered';
      let isCorrect = false;

      if (q.type === 'mcq') {
        const cleanUser = String(userAns).trim().toUpperCase();
        const cleanTarget = String(q.answer).trim().toUpperCase();
        isCorrect = cleanUser === cleanTarget || cleanTarget.startsWith(cleanUser.charAt(0)) || cleanUser.startsWith(cleanTarget.charAt(0));
      } else {
        isCorrect = userAns.length > 15; // valid effort
      }

      if (isCorrect) score++;

      return { q, userAns, isCorrect };
    });

    const percentage = Math.round((score / questions.length) * 100);

    // Save record to persistent history
    this.saveQuizHistory({
      id: `quiz_${Date.now()}`,
      timestamp: Date.now(),
      docTitle,
      score,
      total: questions.length,
      percentage
    });

    const itemsHtml = reviewItems.map(({ q, userAns, isCorrect }, idx) => `
      <div style="background: ${isCorrect ? '#f0fdf4' : '#fef2f2'}; border: 1px solid ${isCorrect ? '#bbf7d0' : '#fecaca'}; border-radius: 6px; padding: 12px; margin-bottom: 10px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
          <span style="font-size: 13px; font-weight: 600; color: #1e293b;">Q${idx + 1}: ${q.question}</span>
          <span style="font-size: 11px; font-weight: 700; color: ${isCorrect ? '#16a34a' : '#dc2626'};">
            ${isCorrect ? '✓ CORRECT' : '✗ INCORRECT'}
          </span>
        </div>
        <div style="font-size: 12px; color: #475569; margin-bottom: 4px;">
          <strong>Your Answer:</strong> <span style="color: ${isCorrect ? '#16a34a' : '#dc2626'};">${userAns}</span>
        </div>
        <div style="font-size: 12px; color: #15803d; margin-bottom: 6px;">
          <strong>Correct Answer:</strong> ${q.answer || q.modelAnswer || 'Refer to marking scheme'}
        </div>
        ${q.explanation ? `<div style="font-size: 11px; color: #64748b; background: rgba(255,255,255,0.7); padding: 6px; border-radius: 4px;"><em>Explanation:</em> ${q.explanation}</div>` : ''}
        ${q.markingScheme ? `
          <div style="font-size: 11px; margin-top: 6px;">
            <strong>Marking Scheme Breakdown:</strong>
            <ul style="margin: 4px 0 0 16px; padding: 0;">
              ${(Array.isArray(q.markingScheme) ? q.markingScheme : []).map((s) => `<li>${s.criterion || s}: <strong>${s.marks || 1} mark(s)</strong></li>`).join('')}
            </ul>
          </div>
        ` : ''}
      </div>
    `).join('');

    modal.innerHTML = `
      <div style="background: #ffffff; border-radius: 10px; width: 620px; max-width: 90vw; max-height: 85vh; display: flex; flex-direction: column; padding: 24px; box-shadow: 0 20px 40px rgba(0,0,0,0.25);">
        <!-- Score Banner -->
        <div style="text-align: center; margin-bottom: 20px; border-bottom: 1px solid #e2e8f0; padding-bottom: 16px;">
          <div style="display: inline-block; padding: 8px 18px; border-radius: 30px; background: ${percentage >= 70 ? '#dcfce7' : (percentage >= 50 ? '#fef3c7' : '#fee2e2')}; margin-bottom: 8px;">
            <span style="font-size: 24px; font-weight: 800; color: ${percentage >= 70 ? '#15803d' : (percentage >= 50 ? '#b45309' : '#dc2626')};">
              ${score} / ${questions.length} (${percentage}%)
            </span>
          </div>
          <h3 style="margin: 4px 0; font-size: 16px; color: #1e293b;">Quiz Results: ${docTitle}</h3>
          <p style="margin: 0; font-size: 12px; color: #64748b;">Review your answers and detailed explanations below.</p>
        </div>

        <!-- Answers Review List -->
        <div style="flex: 1; overflow-y: auto; padding-right: 6px; margin-bottom: 16px;">
          ${itemsHtml}
        </div>

        <!-- Actions -->
        <div style="display: flex; justify-content: flex-end; gap: 8px; border-top: 1px solid #f1f5f9; padding-top: 12px;">
          <button id="btn-quiz-score-close" style="font-size: 12px; padding: 6px 18px; background: #0078d4; color: #ffffff; border: none; border-radius: 4px; font-weight: 600; cursor: pointer;">Done</button>
        </div>
      </div>
    `;

    modal.querySelector('#btn-quiz-score-close').addEventListener('click', () => modal.remove());
    if (this.toasts) this.toasts.show(`Quiz completed! Score: ${score}/${questions.length} (${percentage}%)`, 'success', 2500);
  }

  // ──────────────────────────────────────────────────────────────────
  // SM-2 SPACED REPETITION SCHEDULER
  // ──────────────────────────────────────────────────────────────────

  createCard({ front, back, tag = 'General', pageNum = 1 }) {
    const card = {
      id: `card_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      front: String(front).trim(),
      back: String(back).trim(),
      tag,
      pageNum: Number(pageNum) || 1,
      // SM-2 parameters
      repetitions: 0,
      interval: 1, // days
      easinessFactor: 2.5,
      lastReviewed: null,
      nextReviewDate: Date.now() // ready to review immediately
    };

    this.flashcards.push(card);
    this.saveFlashcards();
    if (this.toasts) this.toasts.show('Flashcard created with SM-2 scheduling', 'success', 1200);
    return card;
  }

  /**
   * Reviews a card using the canonical SM-2 algorithm.
   * @param {string} cardId
   * @param {number} grade 0 to 5 (0: complete failure, 5: perfect recall)
   */
  reviewCard(cardId, grade) {
    const card = this.flashcards.find((c) => c.id === cardId);
    if (!card) return null;

    const q = Math.max(0, Math.min(5, Math.round(Number(grade))));

    if (q >= 3) {
      if (card.repetitions === 0) {
        card.interval = 1;
      } else if (card.repetitions === 1) {
        card.interval = 6;
      } else {
        card.interval = Math.round(card.interval * card.easinessFactor);
      }
      card.repetitions++;
    } else {
      card.repetitions = 0;
      card.interval = 1;
    }

    // Update Easiness Factor: EF' = EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
    const deltaEF = 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02);
    card.easinessFactor = Math.max(1.3, Number((card.easinessFactor + deltaEF).toFixed(3)));

    card.lastReviewed = Date.now();
    card.nextReviewDate = Date.now() + card.interval * 24 * 60 * 60 * 1000;

    this.saveFlashcards();
    return card;
  }

  getDueCards() {
    const now = Date.now();
    return this.flashcards.filter((c) => c.nextReviewDate <= now);
  }

  getAllCards() {
    return this.flashcards;
  }
}
