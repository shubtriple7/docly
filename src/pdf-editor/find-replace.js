/**
 * Docly Find & Replace Controller
 * Searches across all pages with case-sensitive, whole-word, and regex options.
 * Navigates matches and performs replace / replace-all while preserving each run's font & metrics.
 */

export class FindReplaceController {
  constructor(textEngine, store, toasts) {
    this.textEngine = textEngine;
    this.store = store;
    this.toasts = toasts;
    this.matches = [];
    this.currentMatchIndex = -1;
    this.isOpen = false;
  }

  init() {
    this.findInput =
      document.getElementById('find-search-input') || document.getElementById('editor-find-input');
    this.replaceInput = document.getElementById('find-replace-input');
    this.prevBtn =
      document.getElementById('find-prev-btn') || document.getElementById('editor-find-prev');
    this.nextBtn =
      document.getElementById('find-next-btn') || document.getElementById('editor-find-next');
    this.replaceBtn = document.getElementById('find-replace-one-btn');
    this.replaceAllBtn = document.getElementById('find-replace-all-btn');
    this.countLabel =
      document.getElementById('find-count-label') || document.getElementById('editor-find-count');

    this.caseOpt = document.getElementById('find-opt-case');
    this.wordOpt = document.getElementById('find-opt-word');
    this.regexOpt = document.getElementById('find-opt-regex');

    if (this.findInput) {
      this.findInput.addEventListener('input', () => this.performFind());
      this.findInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          if (e.shiftKey) this.prevMatch();
          else this.nextMatch();
        }
      });
    }

    if (this.prevBtn) this.prevBtn.addEventListener('click', () => this.prevMatch());
    if (this.nextBtn) this.nextBtn.addEventListener('click', () => this.nextMatch());
    if (this.replaceBtn) this.replaceBtn.addEventListener('click', () => this.replaceCurrent());
    if (this.replaceAllBtn) this.replaceAllBtn.addEventListener('click', () => this.replaceAll());

    [this.caseOpt, this.wordOpt, this.regexOpt].forEach((opt) => {
      if (opt) opt.addEventListener('change', () => this.performFind());
    });
  }

  getOptions() {
    return {
      caseSensitive: this.caseOpt ? this.caseOpt.checked : false,
      wholeWord: this.wordOpt ? this.wordOpt.checked : false,
      isRegex: this.regexOpt ? this.regexOpt.checked : false
    };
  }

  buildRegex(query, options) {
    if (!query) return null;
    let pattern = query;
    if (!options.isRegex) {
      pattern = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
    if (options.wholeWord) {
      pattern = `\\b${pattern}\\b`;
    }
    const flags = options.caseSensitive ? 'g' : 'gi';
    try {
      return new RegExp(pattern, flags);
    } catch (err) {
      console.warn('Invalid regex:', err);
      return null;
    }
  }

  performFind(queryOverride = null) {
    this.clearHighlights();
    const query =
      queryOverride !== null ? queryOverride : this.findInput ? this.findInput.value : '';
    if (!query) {
      this.matches = [];
      this.currentMatchIndex = -1;
      this.updateCountUI();
      return [];
    }

    const options = this.getOptions();
    const regex = this.buildRegex(query, options);
    if (!regex) {
      this.updateCountUI();
      return [];
    }

    const blocks = document.querySelectorAll('.text-edit-block');
    this.matches = [];

    blocks.forEach((block) => {
      const text = block.dataset.currentText || '';
      let match;
      regex.lastIndex = 0;
      while ((match = regex.exec(text)) !== null) {
        this.matches.push({
          block,
          text,
          matchIndex: match.index,
          matchText: match[0],
          lineId: block.id,
          pageNum: block.dataset.pageNum
        });
        if (!regex.global) break;
      }
    });

    if (this.matches.length > 0) {
      this.currentMatchIndex = 0;
      this.highlightActiveMatch();
    } else {
      this.currentMatchIndex = -1;
    }

    this.updateCountUI();
    return this.matches;
  }

  nextMatch() {
    if (this.matches.length === 0) return;
    this.currentMatchIndex = (this.currentMatchIndex + 1) % this.matches.length;
    this.highlightActiveMatch();
  }

  prevMatch() {
    if (this.matches.length === 0) return;
    this.currentMatchIndex =
      (this.currentMatchIndex - 1 + this.matches.length) % this.matches.length;
    this.highlightActiveMatch();
  }

  highlightActiveMatch() {
    this.clearHighlights();
    if (this.currentMatchIndex < 0 || this.currentMatchIndex >= this.matches.length) return;

    const current = this.matches[this.currentMatchIndex];
    if (current && current.block) {
      current.block.classList.add('find-active-match');
      current.block.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    this.updateCountUI();
  }

  clearHighlights() {
    document.querySelectorAll('.find-active-match').forEach((el) => {
      el.classList.remove('find-active-match');
    });
  }

  updateCountUI() {
    if (!this.countLabel) return;
    if (this.matches.length === 0) {
      this.countLabel.textContent = this.findInput && this.findInput.value ? 'No matches' : '';
    } else {
      this.countLabel.textContent = `${this.currentMatchIndex + 1} of ${this.matches.length}`;
    }
  }

  replaceCurrent(replacementOverride = null) {
    if (this.currentMatchIndex < 0 || this.currentMatchIndex >= this.matches.length) return false;
    const replacement =
      replacementOverride !== null
        ? replacementOverride
        : this.replaceInput
          ? this.replaceInput.value
          : '';
    const m = this.matches[this.currentMatchIndex];
    const text = m.block.dataset.currentText || m.text;

    const newText =
      text.slice(0, m.matchIndex) + replacement + text.slice(m.matchIndex + m.matchText.length);
    this.textEngine.commitTextChange(m.block, newText);

    if (this.toasts)
      this.toasts.show(`Replaced "${m.matchText}" with "${replacement}"`, 'info', 2000);

    // Refresh matches
    this.performFind();
    return true;
  }

  replaceAll(replacementOverride = null, queryOverride = null) {
    const query =
      queryOverride !== null ? queryOverride : this.findInput ? this.findInput.value : '';
    const replacement =
      replacementOverride !== null
        ? replacementOverride
        : this.replaceInput
          ? this.replaceInput.value
          : '';
    if (!query) return 0;

    const options = this.getOptions();
    const regex = this.buildRegex(query, options);
    if (!regex) return 0;

    const blocks = document.querySelectorAll('.text-edit-block');
    let replacedCount = 0;

    blocks.forEach((block) => {
      const text = block.dataset.currentText || '';
      if (regex.test(text)) {
        regex.lastIndex = 0;
        const matchesCount = (text.match(regex) || []).length;
        regex.lastIndex = 0;
        const newText = text.replace(regex, replacement);
        this.textEngine.commitTextChange(block, newText);
        replacedCount += matchesCount;
      }
    });

    if (this.toasts) {
      this.toasts.show(`Replaced ${replacedCount} occurrence(s) across document.`, 'success');
    }

    this.performFind();
    return replacedCount;
  }
}
