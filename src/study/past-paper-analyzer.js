/**
 * Docly Past-Paper Exam Analyzer
 * Multi-PDF loader, regex question & marks extractor,
 * TF-IDF vectorizer + Cosine Similarity clustering (>= 0.45 threshold),
 * topic frequency ranking, interactive table UI with page jumps, and CSV/PDF export.
 */

import { globalStudyStore } from '../core/study-store.js';
import { showInputModal } from '../ui/input-modal.js';

export const STOP_WORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'what', 'explain', 'describe', 'discuss',
  'define', 'with', 'and', 'for', 'from', 'in', 'of', 'to', 'a', 'an', 'by',
  'how', 'why', 'give', 'state', 'write', 'short', 'notes', 'between', 'using',
  'diagram', 'example', 'marks', 'question', 'following', 'briefly', 'calculate',
  'differentiate', 'compare', 'illustrate', 'determine', 'any', 'two', 'three'
]);

function parseMarks(rawStr) {
  if (!rawStr) return 5;
  rawStr = rawStr.trim();
  if (rawStr.includes('=')) {
    const parts = rawStr.split('=');
    const last = parseInt(parts[parts.length - 1], 10);
    if (!isNaN(last) && last > 0) return last;
  }
  if (rawStr.includes('+')) {
    const sum = rawStr.split('+').reduce((acc, part) => acc + (parseInt(part, 10) || 0), 0);
    if (sum > 0) return sum;
  }
  const val = parseInt(rawStr, 10);
  return isNaN(val) ? 5 : val;
}

export class PastPaperAnalyzer {
  constructor(store, eventBus, toasts = null) {
    this.store = store;
    this.eventBus = eventBus;
    this.toasts = toasts;
    this.extractedQuestions = []; // array of { id, text, marks, paperName, pageNum, qNum }
    this.clusteredTopics = []; // array of { topicName, frequency, totalMarks, papers: [], questions: [] }
    this.similarityThreshold = 0.45;
  }

  /**
   * Loads and extracts questions from multiple PDF documents.
   * papers: Array of { name: string, pdfBytes: Uint8Array | ArrayBuffer }
   */
  async loadAndAnalyzePapers(papers = []) {
    const pdfjs = window.pdfjsLib;
    if (!pdfjs) {
      throw new Error('PDF.js is required to parse question papers.');
    }

    this.extractedQuestions = [];

    for (const paper of papers) {
      const docName = paper.name || 'Exam_Paper.pdf';
      const bytes = paper.pdfBytes;
      if (!bytes) continue;

      try {
        const loadingTask = pdfjs.getDocument({ data: bytes.slice ? bytes.slice(0) : bytes });
        const pdfDoc = await loadingTask.promise;

        for (let pNum = 1; pNum <= pdfDoc.numPages; pNum++) {
          const page = await pdfDoc.getPage(pNum);
          const textContent = await page.getTextContent();
          const pageText = textContent.items.map((i) => i.str).join(' ');

          const questionsOnPage = this.extractQuestionsFromText(pageText, docName, pNum);
          this.extractedQuestions.push(...questionsOnPage);
        }
      } catch (err) {
        console.warn(`Failed parsing question paper ${docName}:`, err);
      }
    }

    // Cluster extracted questions using TF-IDF and Cosine Similarity
    this.clusteredTopics = this.clusterQuestions(this.extractedQuestions);
    this.applyUserEdits();
    return this.clusteredTopics;
  }

  /**
   * Extracts questions and allocated marks from text using regex heuristics.
   * Handles multi-line questions, sub-parts (a)(b)(c), multiple mark formats [5 Marks], [10M], (10), [2+3=5].
   */
  extractQuestionsFromText(text, paperName, pageNum) {
    const questions = [];
    if (!text || text.trim().length === 0) return questions;

    // Pattern for question starts:
    // e.g. "Q1.", "Q 2(a)", "Question 3.", "1.", "2.", "(a)", "(b)", "Part A"
    const qPattern = /(?:^|\n|[\.\]\)]\s*|\s{2,})(?:Q(?:uestion)?\.?\s*(\d+[a-z]?|\([a-z\d]+\))|(\d+)\.\s+|(?:\(([a-d])\)\s+))/gim;
    // Pattern for mark annotations:
    // e.g. "[5 Marks]", "[10M]", "(5 Marks)", "[5]", "(10)", "[2+3=5]", "(2+3)"
    const marksPattern = /(?:\[\s*([0-9\+\=]+)\s*(?:marks?|m)?\s*\]|\(\s*([0-9\+\=]+)\s*(?:marks?|m)\s*\))/i;

    const matches = [];
    let match;
    while ((match = qPattern.exec(text)) !== null) {
      const qStartOffset = match[0].search(/[a-z0-9]/i);
      matches.push({
        index: match.index + (qStartOffset !== -1 ? qStartOffset : 0),
        qNum: match[1] || match[2] || (match[3] ? `(${match[3]})` : `Q`)
      });
    }

    if (matches.length === 0) {
      // If no discrete question numbers found, split by paragraphs
      const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim().length > 30);
      paragraphs.forEach((p, idx) => {
        const mMatch = p.match(marksPattern);
        const marks = mMatch ? parseMarks(mMatch[1] || mMatch[2]) : 5;
        questions.push({
          id: `q_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          qNum: `Q${idx + 1}`,
          text: p.trim(),
          marks: marks,
          paperName,
          pageNum
        });
      });
      return questions;
    }

    for (let i = 0; i < matches.length; i++) {
      const current = matches[i];
      const nextIndex = i + 1 < matches.length ? matches[i + 1].index : text.length;
      const qText = text.substring(current.index, nextIndex).trim();

      const mMatch = qText.match(marksPattern);
      const marks = mMatch ? parseMarks(mMatch[1] || mMatch[2]) : 5;

      questions.push({
        id: `q_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        qNum: current.qNum,
        text: qText,
        marks: marks,
        paperName,
        pageNum
      });
    }

    return questions;
  }

  calculatePrecisionRecall(extracted = [], groundTruth = []) {
    if (groundTruth.length === 0) {
      return { precision: 1, recall: 1, f1: 1, tp: 0, fp: extracted.length, fn: 0 };
    }

    let tp = 0;
    const matchedExtracted = new Set();

    groundTruth.forEach((gt) => {
      const gtText = (gt.textFragment || gt.text || '').toLowerCase().trim();
      const gtNum = (gt.qNum || '').toLowerCase().replace(/[^a-z0-9]/g, '');

      const matchIdx = extracted.findIndex((ex, idx) => {
        if (matchedExtracted.has(idx)) return false;
        const exText = (ex.text || '').toLowerCase();
        const exNum = (ex.qNum || '').toLowerCase().replace(/[^a-z0-9]/g, '');

        const numMatch = gtNum && exNum && (gtNum === exNum || exNum.includes(gtNum) || gtNum.includes(exNum));
        const textMatch = gtText && exText.includes(gtText.substring(0, Math.min(gtText.length, 25)));
        return numMatch || textMatch;
      });

      if (matchIdx !== -1) {
        tp++;
        matchedExtracted.add(matchIdx);
      }
    });

    const fp = Math.max(0, extracted.length - tp);
    const fn = Math.max(0, groundTruth.length - tp);
    const precision = (tp + fp) > 0 ? (tp / (tp + fp)) : 0;
    const recall = (tp + fn) > 0 ? (tp / (tp + fn)) : 0;
    const f1 = (precision + recall) > 0 ? (2 * precision * recall / (precision + recall)) : 0;

    return { precision, recall, f1, tp, fp, fn };
  }

  // ──────────────────────────────────────────────────────────────────
  // USER EDITS & MERGE PERSISTENCE
  // ──────────────────────────────────────────────────────────────────

  renameTopic(topicIndex, newName) {
    if (topicIndex >= 0 && topicIndex < this.clusteredTopics.length && newName) {
      this.clusteredTopics[topicIndex].topicName = newName.trim();
      this.saveUserEdits();
      return true;
    }
    return false;
  }

  mergeTopics(sourceIndex, targetIndex) {
    if (sourceIndex === targetIndex) return false;
    if (sourceIndex < 0 || sourceIndex >= this.clusteredTopics.length) return false;
    if (targetIndex < 0 || targetIndex >= this.clusteredTopics.length) return false;

    const source = this.clusteredTopics[sourceIndex];
    const target = this.clusteredTopics[targetIndex];

    target.questions.push(...source.questions);
    target.papers = Array.from(new Set([...target.papers, ...source.papers]));
    target.totalMarks += source.totalMarks;
    target.frequency = target.questions.length;
    target.avgMarks = Math.round(target.totalMarks / target.frequency);

    this.clusteredTopics.splice(sourceIndex, 1);
    this.saveUserEdits();
    return true;
  }

  editQuestion(qId, updatedFields = {}) {
    for (const topic of this.clusteredTopics) {
      const q = topic.questions.find((item) => item.id === qId);
      if (q) {
        if (updatedFields.text !== undefined) q.text = updatedFields.text;
        if (updatedFields.marks !== undefined) q.marks = Number(updatedFields.marks) || 5;
        if (updatedFields.qNum !== undefined) q.qNum = updatedFields.qNum;

        // Recalculate topic metrics
        topic.totalMarks = topic.questions.reduce((sum, item) => sum + (item.marks || 0), 0);
        topic.avgMarks = Math.round(topic.totalMarks / topic.questions.length);
        this.saveUserEdits();
        return true;
      }
    }
    return false;
  }

  splitQuestion(qId, splitText1, splitText2, marks1 = 5, marks2 = 5) {
    for (const topic of this.clusteredTopics) {
      const qIdx = topic.questions.findIndex((item) => item.id === qId);
      if (qIdx !== -1) {
        const original = topic.questions[qIdx];
        const q1 = { ...original, text: splitText1, marks: marks1 };
        const q2 = {
          ...original,
          id: `q_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          qNum: `${original.qNum}(b)`,
          text: splitText2,
          marks: marks2
        };
        topic.questions.splice(qIdx, 1, q1, q2);
        topic.frequency = topic.questions.length;
        topic.totalMarks = topic.questions.reduce((sum, item) => sum + (item.marks || 0), 0);
        topic.avgMarks = Math.round(topic.totalMarks / topic.frequency);
        this.saveUserEdits();
        return true;
      }
    }
    return false;
  }

  saveUserEdits() {
    const edits = {
      topics: this.clusteredTopics.map((t) => ({
        topicName: t.topicName,
        questions: t.questions
      }))
    };
    globalStudyStore.savePastPaperEdits(edits);
  }

  applyUserEdits() {
    const edits = globalStudyStore.getPastPaperEdits();
    if (edits && Array.isArray(edits.topics) && edits.topics.length > 0) {
      // Apply saved topic names and merged groups if matching
      edits.topics.forEach((savedTopic) => {
        const match = this.clusteredTopics.find((t) =>
          t.questions.some((q) => savedTopic.questions.some((sq) => sq.text === q.text))
        );
        if (match && savedTopic.topicName) {
          match.topicName = savedTopic.topicName;
        }
      });
    }
  }

  // ──────────────────────────────────────────────────────────────────
  // TF-IDF VECTORIZER & COSINE SIMILARITY CLUSTERING
  // ──────────────────────────────────────────────────────────────────

  tokenize(text) {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  }

  clusterQuestions(questions) {
    if (!questions || questions.length === 0) return [];

    // 1. Build term vocabulary and document frequencies
    const docTokens = questions.map((q) => this.tokenize(q.text));
    const df = new Map(); // term -> count of questions containing term
    const N = questions.length;

    docTokens.forEach((tokens) => {
      const unique = new Set(tokens);
      unique.forEach((term) => {
        df.set(term, (df.get(term) || 0) + 1);
      });
    });

    // 2. Compute TF-IDF vector for each question
    const tfidfVectors = docTokens.map((tokens) => {
      const tf = new Map();
      tokens.forEach((t) => tf.set(t, (tf.get(t) || 0) + 1));

      const vec = new Map();
      let normSq = 0;
      tf.forEach((count, term) => {
        const idf = Math.log(1 + N / (1 + (df.get(term) || 1)));
        const val = (count / (tokens.length || 1)) * idf;
        vec.set(term, val);
        normSq += val * val;
      });

      return { vec, norm: Math.sqrt(normSq) || 1 };
    });

    // 3. Cluster questions by Cosine Similarity (threshold >= 0.45)
    const clusters = []; // array of { topicName, questions: [], keyTerms: Set }

    questions.forEach((q, qIdx) => {
      const qVec = tfidfVectors[qIdx];
      let bestCluster = null;
      let highestSim = 0;

      for (const cluster of clusters) {
        // Compare with first or representative vector in cluster
        const repVec = cluster.repVec;
        const sim = this.cosineSimilarity(qVec, repVec);
        if (sim > highestSim) {
          highestSim = sim;
          bestCluster = cluster;
        }
      }

      if (highestSim >= this.similarityThreshold && bestCluster) {
        bestCluster.questions.push(q);
      } else {
        // Form a new topic cluster
        const tokens = docTokens[qIdx];
        const topWords = tokens.slice(0, 4).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
        const topicName = topWords || `Exam Topic ${clusters.length + 1}`;

        clusters.push({
          topicName,
          repVec: qVec,
          questions: [q]
        });
      }
    });

    // 4. Summarize clusters & rank by frequency
    const formattedTopics = clusters.map((c) => {
      const uniquePapers = Array.from(new Set(c.questions.map((q) => q.paperName)));
      const totalMarks = c.questions.reduce((sum, q) => sum + (q.marks || 0), 0);
      const avgMarks = Math.round(totalMarks / c.questions.length);

      // Extract the cleanest representative question title
      const cleanest = c.questions.slice().sort((a, b) => a.text.length - b.text.length)[0];
      const topicLabel = cleanest && cleanest.text.length < 70 ?
        cleanest.text.replace(/\[\s*\d+\s*(?:marks?|m)?\s*\]/gi, '').trim() :
        c.topicName;

      return {
        topicName: topicLabel,
        frequency: c.questions.length,
        totalMarks,
        avgMarks,
        papers: uniquePapers,
        questions: c.questions
      };
    });

    // Sort descending by frequency of occurrence across papers
    formattedTopics.sort((a, b) => b.frequency - a.frequency || b.totalMarks - a.totalMarks);
    return formattedTopics;
  }

  cosineSimilarity(itemA, itemB) {
    let dot = 0;
    itemA.vec.forEach((valA, term) => {
      if (itemB.vec.has(term)) {
        dot += valA * itemB.vec.get(term);
      }
    });
    return dot / (itemA.norm * itemB.norm);
  }

  // ──────────────────────────────────────────────────────────────────
  // INTERACTIVE UI & EXPORT
  // ──────────────────────────────────────────────────────────────────

  showAnalysisDialog(pdfViewer = null) {
    let modal = document.getElementById('docly-past-paper-modal');
    if (modal) modal.remove();

    modal = document.createElement('div');
    modal.id = 'docly-past-paper-modal';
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

    const renderTableBody = () => {
      if (this.clusteredTopics.length === 0) {
        return `<tr><td colspan="5" style="text-align: center; padding: 24px; color: #94a3b8;">No topics analyzed yet. Load PDF question papers to begin.</td></tr>`;
      }

      return this.clusteredTopics.map((topic, idx) => {
        const otherTopicsOptions = this.clusteredTopics
          .map((t, oIdx) => oIdx !== idx ? `<option value="${oIdx}">${t.topicName.substring(0, 30)}</option>` : '')
          .filter(Boolean)
          .join('');

        const questionsList = topic.questions.map((q) => `
          <div style="font-size: 11px; color: #334155; margin-bottom: 4px; display: flex; justify-content: space-between; align-items: center; background: #f8fafc; padding: 4px 8px; border-radius: 4px;">
            <span style="flex: 1; margin-right: 8px;"><strong>${q.qNum}:</strong> ${q.text.substring(0, 75)}... [${q.marks}M]</span>
            <div style="display: flex; gap: 4px;">
              <button class="btn-edit-question" data-qid="${q.id}" title="Edit question text and marks" style="border: 1px solid #cbd5e1; background: #ffffff; color: #475569; padding: 2px 5px; border-radius: 3px; font-size: 10px; cursor: pointer;">
                Edit
              </button>
              <button class="btn-jump-source" data-paper="${q.paperName}" data-page="${q.pageNum}" style="border: none; background: #e0f2fe; color: #0284c7; padding: 2px 6px; border-radius: 3px; font-size: 10px; cursor: pointer; font-weight: 500;">
                p.${q.pageNum}
              </button>
            </div>
          </div>
        `).join('');

        return `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 10px 12px; font-size: 13px; font-weight: 600; color: #1e293b; max-width: 220px;">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                <span class="topic-title-label" data-idx="${idx}">${topic.topicName}</span>
                <button class="btn-rename-topic" data-idx="${idx}" title="Rename Topic" style="border: none; background: #f1f5f9; color: #64748b; padding: 2px 5px; border-radius: 3px; font-size: 10px; cursor: pointer;">
                  Rename
                </button>
              </div>
              <div style="margin-top: 6px; display: flex; align-items: center; gap: 4px; font-size: 10px; font-weight: normal; color: #64748b;">
                <span>Merge into:</span>
                <select class="select-merge-topic" data-idx="${idx}" style="font-size: 10px; border: 1px solid #cbd5e1; border-radius: 3px; max-width: 110px; padding: 1px;">
                  <option value="">Select...</option>
                  ${otherTopicsOptions}
                </select>
              </div>
            </td>
            <td style="padding: 10px 12px; text-align: center;">
              <span style="display: inline-block; padding: 2px 8px; border-radius: 12px; font-size: 12px; font-weight: 700; background: ${topic.frequency > 2 ? '#fee2e2' : '#e0e7ff'}; color: ${topic.frequency > 2 ? '#dc2626' : '#4338ca'};">
                ${topic.frequency}x
              </span>
            </td>
            <td style="padding: 10px 12px; font-size: 12px; color: #475569; text-align: center;">
              ${topic.totalMarks} Marks (avg ${topic.avgMarks}M)
            </td>
            <td style="padding: 10px 12px; font-size: 11px; color: #64748b;">
              ${topic.papers.join(', ')}
            </td>
            <td style="padding: 10px 12px;">
              ${questionsList}
            </td>
          </tr>
        `;
      }).join('');
    };

    modal.innerHTML = `
      <div style="background: #ffffff; border-radius: 10px; width: 920px; max-width: 95vw; max-height: 88vh; display: flex; flex-direction: column; padding: 24px; box-shadow: 0 20px 40px rgba(0,0,0,0.25);">
        <!-- Header -->
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; border-bottom: 1px solid #e2e8f0; padding-bottom: 12px;">
          <div>
            <span style="font-size: 11px; font-weight: 700; color: #0078d4; text-transform: uppercase; letter-spacing: 0.5px;">Exam Analytics</span>
            <h3 style="margin: 2px 0 0; font-size: 16px; color: #1e293b;">Past-Paper Question Clustering &amp; Frequency Ranking</h3>
          </div>
          <div style="display: flex; gap: 8px;">
            <button id="btn-ppa-export-csv" style="font-size: 11px; padding: 4px 10px; background: #f0fdf4; color: #15803d; border: 1px solid #bbf7d0; border-radius: 4px; cursor: pointer; font-weight: 500;">Export CSV</button>
            <button id="btn-ppa-export-pdf" style="font-size: 11px; padding: 4px 10px; background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; border-radius: 4px; cursor: pointer; font-weight: 500;">Export PDF</button>
            <button id="btn-close-ppa-modal" style="border: none; background: transparent; font-size: 18px; color: #64748b; cursor: pointer;">&times;</button>
          </div>
        </div>

        <!-- Table Container -->
        <div style="flex: 1; overflow-y: auto; border: 1px solid #e2e8f0; border-radius: 6px;">
          <table style="width: 100%; border-collapse: collapse; text-align: left;">
            <thead>
              <tr style="background: #f8fafc; border-bottom: 1px solid #cbd5e1; font-size: 11px; font-weight: 700; color: #475569;">
                <th style="padding: 10px 12px;">Exam Topic</th>
                <th style="padding: 10px 12px; text-align: center;">Frequency</th>
                <th style="padding: 10px 12px; text-align: center;">Marks Total</th>
                <th style="padding: 10px 12px;">Appearing Papers</th>
                <th style="padding: 10px 12px;">Extracted Questions &amp; Source</th>
              </tr>
            </thead>
            <tbody id="ppa-table-body">
              ${renderTableBody()}
            </tbody>
          </table>
        </div>

        <!-- Footer -->
        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 14px; font-size: 12px; color: #64748b;">
          <span id="ppa-footer-stats">${this.clusteredTopics.length} Clustered Topics from ${this.extractedQuestions.length} Questions</span>
          <button id="btn-ppa-done" style="font-size: 12px; padding: 6px 18px; background: #0078d4; color: #ffffff; border: none; border-radius: 4px; font-weight: 600; cursor: pointer;">Done</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const refreshTable = () => {
      const tbody = modal.querySelector('#ppa-table-body');
      if (tbody) tbody.innerHTML = renderTableBody();
      const stats = modal.querySelector('#ppa-footer-stats');
      if (stats) stats.textContent = `${this.clusteredTopics.length} Clustered Topics from ${this.extractedQuestions.length} Questions`;
      bindTableActions();
    };

    const bindTableActions = () => {
      // Rename topic button
      modal.querySelectorAll('.btn-rename-topic').forEach((btn) => {
        btn.onclick = async () => {
          const idx = parseInt(btn.getAttribute('data-idx'), 10);
          const current = this.clusteredTopics[idx]?.topicName || '';
          const newName = await showInputModal({
            title: 'Rename Topic',
            label: 'New topic title:',
            defaultValue: current,
            confirmText: 'Rename'
          });
          if (newName && newName.trim()) {
            this.renameTopic(idx, newName.trim());
            refreshTable();
            if (this.toasts) this.toasts.show('Topic renamed', 'success', 1200);
          }
        };
      });

      // Merge topic select
      modal.querySelectorAll('.select-merge-topic').forEach((select) => {
        select.onchange = () => {
          const sourceIdx = parseInt(select.getAttribute('data-idx'), 10);
          const targetIdx = parseInt(select.value, 10);
          if (!isNaN(targetIdx)) {
            const confirmed = confirm(`Merge "${this.clusteredTopics[sourceIdx].topicName}" into "${this.clusteredTopics[targetIdx].topicName}"?`);
            if (confirmed) {
              this.mergeTopics(sourceIdx, targetIdx);
              refreshTable();
              if (this.toasts) this.toasts.show('Topics merged successfully', 'success', 1500);
            } else {
              select.value = '';
            }
          }
        };
      });

      // Edit question button
      modal.querySelectorAll('.btn-edit-question').forEach((btn) => {
        btn.onclick = async () => {
          const qId = btn.getAttribute('data-qid');
          let currentQ = null;
          for (const t of this.clusteredTopics) {
            const found = t.questions.find((q) => q.id === qId);
            if (found) { currentQ = found; break; }
          }
          if (!currentQ) return;

          const newText = await showInputModal({
            title: 'Edit Question',
            label: 'Question text:',
            defaultValue: currentQ.text,
            confirmText: 'Next'
          });
          if (newText !== null && newText.trim()) {
            const newMarks = await showInputModal({
              title: 'Edit Question Marks',
              label: 'Marks allocated:',
              defaultValue: String(currentQ.marks || 5),
              confirmText: 'Save'
            });
            this.editQuestion(qId, { text: newText.trim(), marks: Number(newMarks) || currentQ.marks });
            refreshTable();
            if (this.toasts) this.toasts.show('Question updated', 'success', 1200);
          }
        };
      });

      // Source Jump Links
      modal.querySelectorAll('.btn-jump-source').forEach((btn) => {
        btn.onclick = () => {
          const pNum = parseInt(btn.getAttribute('data-page'), 10);
          if (pdfViewer && typeof pdfViewer.scrollToPage === 'function' && pNum) {
            pdfViewer.scrollToPage(pNum);
            modal.remove();
            if (this.toasts) this.toasts.show(`Jumped to Page ${pNum}`, 'info', 1200);
          }
        };
      });
    };

    modal.querySelector('#btn-close-ppa-modal').addEventListener('click', () => modal.remove());
    modal.querySelector('#btn-ppa-done').addEventListener('click', () => modal.remove());
    modal.querySelector('#btn-ppa-export-csv').addEventListener('click', () => this.exportToCsv());
    modal.querySelector('#btn-ppa-export-pdf').addEventListener('click', () => this.exportToPdf());

    bindTableActions();
    return modal;
  }

  exportToCsv(fileName = 'Past_Paper_Topic_Analysis.csv') {
    let csv = `Topic,Frequency,Total Marks,Average Marks,Appearing Papers,Questions Count\n`;
    this.clusteredTopics.forEach((t) => {
      const topicName = t.topicName.replace(/"/g, '""');
      const papers = t.papers.join('; ').replace(/"/g, '""');
      csv += `"${topicName}",${t.frequency},${t.totalMarks},${t.avgMarks},"${papers}",${t.questions.length}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    this.downloadFile(blob, fileName);
    if (this.toasts) this.toasts.show('Exported topic analysis to CSV', 'success');
    return csv;
  }

  async exportToPdf(fileName = 'Past_Paper_Analysis_Report.pdf') {
    const PDFLib = window.PDFLib || (typeof require !== 'undefined' ? require('pdf-lib') : null);
    if (!PDFLib) {
      if (this.toasts) this.toasts.show('pdf-lib not available for PDF report', 'error');
      return null;
    }

    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    const doc = await PDFDocument.create();
    const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
    const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

    let page = doc.addPage([595.28, 841.89]);
    const { width, height } = page.getSize();
    let y = height - 50;

    // Header
    page.drawText('Past-Paper Question Frequency & Topic Analysis', {
      x: 50,
      y,
      size: 16,
      font: fontBold,
      color: rgb(0, 0.47, 0.83)
    });
    y -= 20;

    page.drawText(`Generated on: ${new Date().toLocaleDateString()} | Analyzed Topics: ${this.clusteredTopics.length}`, {
      x: 50,
      y,
      size: 10,
      font: fontRegular,
      color: rgb(0.35, 0.4, 0.45)
    });
    y -= 25;

    // Table Header
    page.drawRectangle({
      x: 50,
      y: y - 5,
      width: width - 100,
      height: 20,
      color: rgb(0.95, 0.96, 0.98)
    });

    page.drawText('Exam Topic', { x: 55, y, size: 10, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
    page.drawText('Freq', { x: 340, y, size: 10, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
    page.drawText('Marks', { x: 380, y, size: 10, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
    page.drawText('Papers', { x: 430, y, size: 10, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
    y -= 22;

    for (const topic of this.clusteredTopics) {
      if (y < 60) {
        page = doc.addPage([595.28, 841.89]);
        y = height - 50;
      }

      const safeTopic = topic.topicName.length > 50 ? topic.topicName.substring(0, 50) + '...' : topic.topicName;
      page.drawText(safeTopic, { x: 55, y, size: 9, font: fontRegular, color: rgb(0.15, 0.15, 0.15) });
      page.drawText(`${topic.frequency}x`, { x: 340, y, size: 9, font: fontBold, color: rgb(0.8, 0.15, 0.15) });
      page.drawText(`${topic.totalMarks}M`, { x: 380, y, size: 9, font: fontRegular, color: rgb(0.2, 0.2, 0.2) });

      const safePapers = topic.papers.join(', ').substring(0, 20);
      page.drawText(safePapers, { x: 430, y, size: 8, font: fontRegular, color: rgb(0.4, 0.4, 0.4) });

      y -= 16;
    }

    const pdfBytes = await doc.save();
    this.downloadFile(new Blob([pdfBytes], { type: 'application/pdf' }), fileName);
    if (this.toasts) this.toasts.show('Exported topic analysis report to PDF', 'success');
    return pdfBytes;
  }

  downloadFile(blob, fileName) {
    if (typeof window === 'undefined') return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}
