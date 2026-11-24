/**
 * Docly Study Tracker Engine
 * 1. Pomodoro Timer: start, pause, reset, configurable intervals, toast alerts, status bar widget, state persistence.
 * 2. Per-Document Reading Progress Tracker: visited pages %, accumulated reading time, last scroll/page position, resume on reopen.
 */

import { globalStudyStore } from '../core/study-store.js';
import { showInputModal } from '../ui/input-modal.js';

export class StudyTracker {
  constructor(store, eventBus, toasts = null) {
    this.store = store;
    this.eventBus = eventBus;
    this.toasts = toasts;

    // Pomodoro State
    this.workMinutes = 25;
    this.breakMinutes = 5;
    this.isBreak = false;
    this.timerSeconds = 25 * 60;
    this.isTimerRunning = false;
    this.timerInterval = null;
    this.completedSessions = 0;

    // Document Reading Progress Map: docId -> { visitedPages: Set, totalPages, timeSpentSec, lastPage, lastScrollPct }
    this.docProgress = new Map();
    this.activeDocId = null;
    this.readingHeartbeat = null;

    this.loadState();
    this.bindEvents();
  }

  loadState() {
    try {
      let pomoData = globalStudyStore.getPomodoroState();
      if (!pomoData && typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('docly_pomodoro_state');
        if (raw) pomoData = JSON.parse(raw);
      }

      if (pomoData) {
        this.workMinutes = pomoData.workMinutes || 25;
        this.breakMinutes = pomoData.breakMinutes || 5;
        this.completedSessions = pomoData.completedSessions || 0;
        this.isBreak = !!pomoData.isBreak;
        const savedSeconds = pomoData.timerSeconds !== undefined ? pomoData.timerSeconds : this.workMinutes * 60;

        // Survive restart: calculate exact elapsed seconds if timer was running
        if (pomoData.isRunning && pomoData.lastTimestamp) {
          const elapsedSec = Math.floor((Date.now() - pomoData.lastTimestamp) / 1000);
          const remaining = savedSeconds - elapsedSec;
          if (remaining <= 0) {
            this.timerSeconds = 0;
            this.isTimerRunning = false;
            // Mark session as finished
            this.completedSessions++;
            this.isBreak = !this.isBreak;
            this.timerSeconds = (this.isBreak ? this.breakMinutes : this.workMinutes) * 60;
          } else {
            this.timerSeconds = remaining;
            this.isTimerRunning = true;
            this.resumeTimerInterval();
          }
        } else {
          this.timerSeconds = savedSeconds;
          this.isTimerRunning = false;
        }
      }

      if (typeof localStorage !== 'undefined') {
        const readData = localStorage.getItem('docly_reading_progress');
        if (readData) {
          const parsed = JSON.parse(readData);
          Object.keys(parsed).forEach((docId) => {
            const item = parsed[docId];
            this.docProgress.set(docId, {
              visitedPages: new Set(item.visitedPages || [1]),
              totalPages: item.totalPages || 1,
              timeSpentSec: item.timeSpentSec || 0,
              lastPage: item.lastPage || 1,
              lastScrollPct: item.lastScrollPct || 0
            });
          });
        }
      }
    } catch (err) {
      console.warn('Failed loading study tracker state:', err);
    }
  }

  saveState() {
    try {
      const stateObj = {
        workMinutes: this.workMinutes,
        breakMinutes: this.breakMinutes,
        completedSessions: this.completedSessions,
        timerSeconds: this.timerSeconds,
        isBreak: this.isBreak,
        isRunning: this.isTimerRunning,
        lastTimestamp: Date.now()
      };

      globalStudyStore.savePomodoroState(stateObj);

      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('docly_pomodoro_state', JSON.stringify(stateObj));

        const readObj = {};
        this.docProgress.forEach((val, key) => {
          readObj[key] = {
            visitedPages: Array.from(val.visitedPages),
            totalPages: val.totalPages,
            timeSpentSec: val.timeSpentSec,
            lastPage: val.lastPage,
            lastScrollPct: val.lastScrollPct
          };
        });
        localStorage.setItem('docly_reading_progress', JSON.stringify(readObj));
      }
    } catch (err) {
      console.warn('Failed saving study tracker state:', err);
    }
  }

  resumeTimerInterval() {
    if (this.timerInterval) clearInterval(this.timerInterval);
    this.timerInterval = setInterval(() => {
      this.timerSeconds--;
      this.updatePomodoroPill();

      if (this.timerSeconds <= 0) {
        this.onPomodoroComplete();
      }
    }, 1000);
  }

  initStatusBar() {
    const statusBar = document.getElementById('editor-statusbar');
    if (!statusBar) return;

    // Check if pomodoro widget already exists
    let pomoWidget = document.getElementById('pomodoro-status-pill');
    if (!pomoWidget) {
      const leftStatus = statusBar.querySelector('.status-left') || statusBar;

      pomoWidget = document.createElement('div');
      pomoWidget.id = 'pomodoro-status-pill';
      pomoWidget.className = 'status-study-pill';
      pomoWidget.title = 'Docly Pomodoro Focus Timer (Click to Toggle / Pause)';
      pomoWidget.style.display = 'inline-flex';
      pomoWidget.style.alignItems = 'center';
      pomoWidget.style.gap = '6px';
      pomoWidget.style.padding = '2px 8px';
      pomoWidget.style.margin = '0 6px';
      pomoWidget.style.borderRadius = '12px';
      pomoWidget.style.background = '#f1f5f9';
      pomoWidget.style.fontSize = '11px';
      pomoWidget.style.fontWeight = '600';
      pomoWidget.style.color = '#334155';
      pomoWidget.style.cursor = 'pointer';
      pomoWidget.style.userSelect = 'none';

      pomoWidget.innerHTML = `
        <span id="pomo-play-btn" style="display: flex; align-items: center; justify-content: center; width: 14px; height: 14px; color: #0078d4;">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
        </span>
        <span id="pomo-time-label">${this.formatTime(this.timerSeconds)}</span>
        <span id="pomo-mode-badge" style="font-size: 9px; padding: 1px 4px; border-radius: 6px; background: #e2e8f0; color: #475569;">${this.isBreak ? 'Break' : 'Focus'}</span>
      `;

      leftStatus.appendChild(pomoWidget);

      pomoWidget.addEventListener('click', (e) => {
        if (e.target.id === 'pomo-play-btn' || pomoWidget.contains(e.target)) {
          this.togglePomodoro();
        }
      });

      // Right-click to show settings/reset
      pomoWidget.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this.showPomodoroMenu(e.clientX, e.clientY);
      });
    }

    // Reading progress pill
    let readWidget = document.getElementById('reading-progress-pill');
    if (!readWidget) {
      const leftStatus = statusBar.querySelector('.status-left') || statusBar;

      readWidget = document.createElement('div');
      readWidget.id = 'reading-progress-pill';
      readWidget.className = 'status-study-pill';
      readWidget.title = 'Document Reading Progress & Time Spent';
      readWidget.style.display = 'inline-flex';
      readWidget.style.alignItems = 'center';
      readWidget.style.gap = '6px';
      readWidget.style.padding = '2px 8px';
      readWidget.style.margin = '0 6px';
      readWidget.style.borderRadius = '12px';
      readWidget.style.background = '#f0fdf4';
      readWidget.style.border = '1px solid #bbf7d0';
      readWidget.style.fontSize = '11px';
      readWidget.style.fontWeight = '500';
      readWidget.style.color = '#15803d';

      readWidget.innerHTML = `
        <span id="reading-pct-label">Read: 0%</span>
        <span style="color: #cbd5e1;">|</span>
        <span id="reading-time-label">0m</span>
      `;

      leftStatus.appendChild(readWidget);
    }

    this.updateStatusBarPills();
  }

  bindEvents() {
    if (this.eventBus) {
      this.eventBus.on('page:changed', ({ pageNum, totalPages, docId }) => {
        this.recordPageVisit(pageNum, totalPages, docId);
      });

      this.eventBus.on('document:changed', ({ docId, totalPages }) => {
        this.onDocumentChanged(docId, totalPages);
      });
    }

    // Start 1-second background reading heartbeat timer
    if (!this.readingHeartbeat) {
      this.readingHeartbeat = setInterval(() => {
        if (this.activeDocId && this.docProgress.has(this.activeDocId)) {
          const p = this.docProgress.get(this.activeDocId);
          p.timeSpentSec = (p.timeSpentSec || 0) + 1;
          this.updateReadingPill();
          if (p.timeSpentSec % 30 === 0) {
            this.saveState();
          }
        }
      }, 1000);
    }
  }

  // ──────────────────────────────────────────────────────────────────
  // POMODORO TIMER IMPLEMENTATION
  // ──────────────────────────────────────────────────────────────────

  togglePomodoro() {
    if (this.isTimerRunning) {
      this.pausePomodoro();
    } else {
      this.startPomodoro();
    }
  }

  startPomodoro() {
    if (this.isTimerRunning) return;
    this.isTimerRunning = true;

    this.timerInterval = setInterval(() => {
      this.timerSeconds--;
      this.updatePomodoroPill();

      if (this.timerSeconds <= 0) {
        this.onPomodoroComplete();
      }
    }, 1000);

    this.updatePomodoroPill();
    if (this.toasts) this.toasts.show(`Pomodoro started (${this.isBreak ? 'Break' : 'Focus'} session)`, 'info', 1500);
  }

  pausePomodoro() {
    if (!this.isTimerRunning) return;
    this.isTimerRunning = false;
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    this.saveState();
    this.updatePomodoroPill();
    if (this.toasts) this.toasts.show('Pomodoro paused', 'info', 1200);
  }

  resetPomodoro(workMin = null, breakMin = null) {
    this.pausePomodoro();
    if (workMin !== null) this.workMinutes = Number(workMin) || 25;
    if (breakMin !== null) this.breakMinutes = Number(breakMin) || 5;
    this.isBreak = false;
    this.timerSeconds = this.workMinutes * 60;
    this.saveState();
    this.updatePomodoroPill();
    if (this.toasts) this.toasts.show(`Pomodoro reset to ${this.workMinutes}m work`, 'info', 1500);
  }

  onPomodoroComplete() {
    this.pausePomodoro();

    const title = 'Docly Pomodoro';
    let body = '';

    if (!this.isBreak) {
      this.completedSessions++;
      this.isBreak = true;
      this.timerSeconds = this.breakMinutes * 60;
      body = `Focus session complete! Take a ${this.breakMinutes}-minute break.`;
      if (this.toasts) {
        this.toasts.show(body, 'success', 4000);
      }
    } else {
      this.isBreak = false;
      this.timerSeconds = this.workMinutes * 60;
      body = `Break over! Ready for the next focus sprint?`;
      if (this.toasts) {
        this.toasts.show(body, 'info', 4000);
      }
    }

    // Trigger OS-level notification via Electron IPC
    if (typeof window !== 'undefined' && window.electronAPI && typeof window.electronAPI.showNotification === 'function') {
      window.electronAPI.showNotification({ title, body });
    } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(title, { body });
      } catch {}
    }

    this.saveState();
    this.updatePomodoroPill();

    // Pulse the pill visually
    const pill = document.getElementById('pomodoro-status-pill');
    if (pill) {
      pill.style.animation = 'pulse 1s infinite alternate';
      setTimeout(() => { pill.style.animation = ''; }, 6000);
    }
  }

  formatTime(totalSec) {
    const sec = Math.max(0, Math.floor(totalSec));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  updatePomodoroPill() {
    const timeEl = document.getElementById('pomo-time-label');
    const badgeEl = document.getElementById('pomo-mode-badge');
    const playBtn = document.getElementById('pomo-play-btn');

    if (timeEl) timeEl.textContent = this.formatTime(this.timerSeconds);
    if (badgeEl) {
      badgeEl.textContent = this.isBreak ? 'Break' : 'Focus';
      badgeEl.style.background = this.isBreak ? '#dcfce7' : '#e0e7ff';
      badgeEl.style.color = this.isBreak ? '#15803d' : '#4338ca';
    }
    if (playBtn) {
      playBtn.innerHTML = this.isTimerRunning
        ? `<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>`
        : `<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>`;
    }
  }

  showPomodoroMenu(x, _y) {
    document.querySelectorAll('.docly-context-menu').forEach((m) => m.remove());

    const menu = document.createElement('div');
    menu.className = 'docly-context-menu';
    menu.style.position = 'fixed';
    menu.style.bottom = '30px';
    menu.style.left = `${Math.min(window.innerWidth - 200, x)}px`;
    menu.style.zIndex = '9999';
    menu.style.background = '#ffffff';
    menu.style.border = '1px solid #cbd5e1';
    menu.style.borderRadius = '6px';
    menu.style.boxShadow = '0 8px 20px rgba(0,0,0,0.15)';
    menu.style.padding = '6px 0';
    menu.style.fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    menu.style.fontSize = '12px';

    menu.innerHTML = `
      <div class="menu-item" id="pomo-act-reset" style="padding: 6px 14px; cursor: pointer; color: #1e293b;">Reset Timer</div>
      <div class="menu-item" id="pomo-act-switch" style="padding: 6px 14px; cursor: pointer; color: #1e293b;">Switch to ${this.isBreak ? 'Focus' : 'Break'}</div>
      <div class="menu-item" id="pomo-act-cfg" style="padding: 6px 14px; cursor: pointer; color: #1e293b; border-top: 1px solid #f1f5f9;">Configure Intervals...</div>
    `;

    document.body.appendChild(menu);

    menu.querySelector('#pomo-act-reset').addEventListener('click', () => {
      this.resetPomodoro();
      menu.remove();
    });

    menu.querySelector('#pomo-act-switch').addEventListener('click', () => {
      this.isBreak = !this.isBreak;
      this.timerSeconds = (this.isBreak ? this.breakMinutes : this.workMinutes) * 60;
      this.updatePomodoroPill();
      menu.remove();
    });

    menu.querySelector('#pomo-act-cfg').addEventListener('click', async () => {
      menu.remove();
      const newWork = await showInputModal({
        title: 'Pomodoro Settings',
        label: 'Focus duration (minutes):',
        defaultValue: String(this.workMinutes),
        confirmText: 'Next'
      });
      if (newWork === null) return;
      const newBreak = await showInputModal({
        title: 'Pomodoro Settings',
        label: 'Break duration (minutes):',
        defaultValue: String(this.breakMinutes),
        confirmText: 'Apply'
      });
      if (newWork) this.workMinutes = parseInt(newWork, 10) || 25;
      if (newBreak) this.breakMinutes = parseInt(newBreak, 10) || 5;
      this.resetPomodoro();
    });

    const closeHandler = (e) => {
      if (!menu.contains(e.target)) {
        menu.remove();
        window.removeEventListener('pointerdown', closeHandler);
      }
    };
    setTimeout(() => window.addEventListener('pointerdown', closeHandler), 50);
  }

  // ──────────────────────────────────────────────────────────────────
  // READING PROGRESS TRACKER
  // ──────────────────────────────────────────────────────────────────

  onDocumentChanged(docId, totalPages = null) {
    if (!docId) return;
    this.activeDocId = docId;

    if (!this.docProgress.has(docId)) {
      this.docProgress.set(docId, {
        visitedPages: new Set([1]),
        totalPages: totalPages || 1,
        timeSpentSec: 0,
        lastPage: 1,
        lastScrollPct: 0
      });
    } else {
      const p = this.docProgress.get(docId);
      if (totalPages) p.totalPages = totalPages;

      // Auto-prompt / resume if user read past page 1
      if (p.lastPage > 1) {
        if (this.toasts) {
          this.toasts.show(
            `Resume reading at page ${p.lastPage}?`,
            'info',
            5000,
            {
              actionLabel: 'Jump',
              onAction: () => {
                this.eventBus.emit('command:execute', {
                  commandId: 'pdf.goto-page',
                  args: { pageNum: p.lastPage }
                });
              }
            }
          );
        }
      }
    }

    this.updateReadingPill();
  }

  recordPageVisit(pageNum, totalPages = null, docId = null) {
    const targetDocId = docId || this.activeDocId;
    if (!targetDocId) return;

    if (!this.docProgress.has(targetDocId)) {
      this.docProgress.set(targetDocId, {
        visitedPages: new Set(),
        totalPages: totalPages || 1,
        timeSpentSec: 0,
        lastPage: pageNum,
        lastScrollPct: 0
      });
    }

    const p = this.docProgress.get(targetDocId);
    if (totalPages) p.totalPages = totalPages;
    p.visitedPages.add(Number(pageNum));
    p.lastPage = Number(pageNum);

    this.updateReadingPill();
    this.saveState();
  }

  updateReadingPill() {
    const pctLabel = document.getElementById('reading-pct-label');
    const timeLabel = document.getElementById('reading-time-label');
    if (!pctLabel || !this.activeDocId || !this.docProgress.has(this.activeDocId)) return;

    const p = this.docProgress.get(this.activeDocId);
    const total = Math.max(1, p.totalPages || 1);
    const visited = Math.min(total, p.visitedPages.size);
    const pct = Math.round((visited / total) * 100);

    pctLabel.textContent = `Read: ${pct}% (p.${p.lastPage}/${total})`;

    if (timeLabel) {
      const minutes = Math.floor((p.timeSpentSec || 0) / 60);
      timeLabel.textContent = `${minutes}m`;
    }
  }

  updateStatusBarPills() {
    this.updatePomodoroPill();
    this.updateReadingPill();
  }

  getProgress(docId = null) {
    const id = docId || this.activeDocId;
    return this.docProgress.get(id) || null;
  }
}
