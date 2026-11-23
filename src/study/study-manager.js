/**
 * Docly Student Study Engine
 * Color-coded highlights (Concept, Marks, Warning, Formula, Doubt), flashcards, quiz and pomodoro timer.
 */

export const HighlightCategories = {
  CONCEPT: { id: 'concept', label: 'Concept', color: '#ffeb3b', textColor: '#000' },
  FIVE_TEN_MARKS: { id: 'marks', label: '5/10 Marks', color: '#4caf50', textColor: '#fff' },
  WARNING: { id: 'warning', label: 'Trap/Warning', color: '#f44336', textColor: '#fff' },
  FORMULA: { id: 'formula', label: 'Formula', color: '#2196f3', textColor: '#fff' },
  DOUBT: { id: 'doubt', label: 'Doubt', color: '#9c27b0', textColor: '#fff' }
};

export class StudyManager {
  constructor(store, eventBus) {
    this.store = store;
    this.eventBus = eventBus;
    this.highlights = new Map(); // id -> highlight object
    this.timer = null;
    this.timerSeconds = 25 * 60; // 25 min default pomodoro
    this.isTimerRunning = false;
  }

  addHighlight({ pageNum, rect, text, category = 'concept', note = '' }) {
    const id = `hl_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    const hl = { id, pageNum, rect, text, category, note, timestamp: Date.now() };
    this.highlights.set(id, hl);

    this.store.pushAction({
      description: `Add ${category} highlight on page ${pageNum}`,
      undo: () => this.removeHighlight(id),
      redo: () => this.highlights.set(id, hl)
    });

    this.eventBus.emit('highlight:added', hl);
    return hl;
  }

  removeHighlight(id) {
    const hl = this.highlights.get(id);
    if (!hl) return;
    this.highlights.delete(id);
    this.eventBus.emit('highlight:removed', id);
  }

  getHighlightsByPage(pageNum) {
    return Array.from(this.highlights.values()).filter((h) => h.pageNum === pageNum);
  }

  getAllHighlights() {
    return Array.from(this.highlights.values());
  }

  // Pomodoro Timer
  startPomodoro(onTick = null) {
    if (this.isTimerRunning) return;
    this.isTimerRunning = true;
    this.timer = setInterval(() => {
      this.timerSeconds--;
      if (typeof onTick === 'function') onTick(this.timerSeconds);
      if (this.timerSeconds <= 0) {
        this.stopPomodoro();
        this.eventBus.emit('toast:show', {
          message: 'Pomodoro complete! Time for a break.',
          type: 'info'
        });
      }
    }, 1000);
  }

  stopPomodoro() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.isTimerRunning = false;
  }

  resetPomodoro(minutes = 25) {
    this.stopPomodoro();
    this.timerSeconds = minutes * 60;
  }
}
