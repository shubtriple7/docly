/**
 * Docly Session Manager
 * Crash-safe session journal, autosave loop, and startup recovery.
 */

export class SessionManager {
  constructor(store, eventBus, toasts, tabManager) {
    this.store = store;
    this.eventBus = eventBus;
    this.toasts = toasts;
    this.tabManager = tabManager;
    this.autosaveTimer = null;
    this.intervalSeconds = 30; // default 30s
    this.isAutosaveEnabled = true;
    this.modal = null;
  }

  async init() {
    this.setupModal();
    this.bindEvents();
    this.startAutosaveLoop();
    await this.checkCrashRecovery();
  }

  setupModal() {
    if (document.getElementById('session-recovery-modal')) {
      this.modal = document.getElementById('session-recovery-modal');
      return;
    }

    this.modal = document.createElement('div');
    this.modal.id = 'session-recovery-modal';
    this.modal.className = 'docly-modal-overlay';
    this.modal.style.cssText = `
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.6);
      backdrop-filter: blur(3px);
      z-index: 10000;
      display: none;
      align-items: center;
      justify-content: center;
    `;

    this.modal.innerHTML = `
      <div class="docly-modal-card" style="width: 520px; background: var(--sheet-bg, #23252a); border: 1px solid var(--ribbon-border, rgba(255,255,255,0.15)); border-radius: 8px; box-shadow: 0 20px 50px rgba(0,0,0,0.6); color: var(--text-dark, #fff); overflow: hidden; display: flex; flex-direction: column;">
        <div style="padding: 18px 24px; border-bottom: 1px solid var(--ribbon-border, rgba(255,255,255,0.1)); display: flex; align-items: center; justify-content: space-between;">
          <div style="display: flex; align-items: center; gap: 10px;">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#e67e22" stroke-width="2">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
              <line x1="12" y1="9" x2="12" y2="13"/>
              <line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
            <h3 style="font-size: 16px; font-weight: 600; margin: 0;">Recover Previous Session</h3>
          </div>
          <button id="session-recover-close" class="modal-close-btn" style="background: none; border: none; color: #888; font-size: 18px; cursor: pointer;">&times;</button>
        </div>
        <div style="padding: 20px 24px; font-size: 13px; line-height: 1.5;">
          <p style="margin-bottom: 14px; color: var(--text-muted, #aaa);">
            Docly detected that the previous session ended unexpectedly. The following open documents and unsaved edits can be automatically restored:
          </p>
          <div id="session-recovery-list" style="max-height: 200px; overflow-y: auto; background: rgba(0,0,0,0.2); border: 1px solid var(--ribbon-border, rgba(255,255,255,0.08)); border-radius: 6px; padding: 10px 14px; margin-bottom: 16px;">
            <!-- Document list injected here -->
          </div>
          <p style="font-size: 11px; color: var(--text-muted, #888); margin: 0;">
            Restoring will reload open tabs, scroll positions, zoom settings, and text edits.
          </p>
        </div>
        <div style="padding: 14px 24px; background: rgba(0,0,0,0.15); border-top: 1px solid var(--ribbon-border, rgba(255,255,255,0.08)); display: flex; justify-content: flex-end; gap: 12px;">
          <button id="session-recover-discard" class="secondary-btn" style="padding: 8px 16px; border-radius: 4px; font-size: 13px; background: rgba(255,255,255,0.08); border: 1px solid var(--ribbon-border, rgba(255,255,255,0.15)); color: inherit; cursor: pointer;">
            Discard
          </button>
          <button id="session-recover-btn" class="primary-btn" style="padding: 8px 18px; border-radius: 4px; font-size: 13px; font-weight: 600; background: var(--accent-doc, #446995); border: none; color: #fff; cursor: pointer;">
            Restore Session
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(this.modal);
  }

  bindEvents() {
    const events = ['doc:created', 'doc:closed', 'doc:switched', 'doc:modified', 'form:changed', 'text:edited', 'theme:changed'];
    events.forEach((evt) => {
      this.eventBus.on(evt, () => this.debounceSave());
    });

    window.addEventListener('beforeunload', () => {
      this.saveSessionSync(false); // clean exit flag
    });

    window.addEventListener('error', (err) => {
      this.logCrash(err.message, err.error ? err.error.stack : '');
    });

    window.addEventListener('unhandledrejection', (evt) => {
      this.logCrash(String(evt.reason), evt.reason && evt.reason.stack);
    });
  }

  async logCrash(message, stack) {
    if (window.electronAPI && typeof window.electronAPI.logCrash === 'function') {
      try {
        await window.electronAPI.logCrash({ type: 'RENDERER_ERROR', message, stack });
      } catch {}
    }
  }

  startAutosaveLoop() {
    if (this.autosaveTimer) clearInterval(this.autosaveTimer);
    if (!this.isAutosaveEnabled || this.intervalSeconds <= 0) return;

    this.autosaveTimer = setInterval(() => {
      this.saveSession();
    }, this.intervalSeconds * 1000);
  }

  setAutosaveInterval(seconds) {
    const interval = Number(seconds);
    this.intervalSeconds = seconds !== null && seconds !== '' && Number.isFinite(interval) && interval >= 0 ? interval : 30;
    this.isAutosaveEnabled = this.intervalSeconds > 0;
    this.startAutosaveLoop();
  }

  debounceSave() {
    if (this._debounceTimeout) clearTimeout(this._debounceTimeout);
    this._debounceTimeout = setTimeout(() => {
      this.saveSession();
    }, 1000);
  }

  getSessionSnapshot(crashed = true) {
    const state = this.store.getState();
    let snapshotBudget = window.electronAPI ? 4 * 1024 * 1024 : 256 * 1024;
    const documents = (state.documents || []).map((doc) => {
      let sourceSnapshot = null;
      const sourceBytes = doc.type === 'pdf' ? doc.pdfBytes : doc.officeBytes;
      if ((!doc.filePath || doc.isModified) && sourceBytes?.byteLength <= snapshotBudget) {
        snapshotBudget -= sourceBytes.byteLength;
        sourceSnapshot = sourceBytes.toBase64();
      }
      let scrollY = 0;
      const vp = document.getElementById('paper-viewport') || document.querySelector('.editor-scroll-container');
      if (vp && doc.id === state.activeDocId) {
        scrollY = vp.scrollTop;
      }
      return {
        id: doc.id,
        type: doc.type,
        title: doc.title,
        filePath: doc.filePath || null,
        pdfSnapshot: doc.type === 'pdf' ? sourceSnapshot : null,
        officeSnapshot: doc.officeBytes ? sourceSnapshot : null,
        nativeOffice: Boolean(doc.officeBytes),
        fingerprint: doc.fingerprint || null,
        scrollPos: scrollY || doc.scrollPos || 0,
        zoomLevel: doc.zoomLevel || state.zoomLevel || 100,
        isModified: Boolean(doc.isModified),
        edits: doc.edits || {},
        pdfAnnotations: doc.type === 'pdf' ? (doc.pdfAnnotations || []).filter((item) => ['note', 'shape'].includes(item.type)) : null,
        signatures: doc.type === 'pdf' ? doc.signatures || {} : null,
        inkStrokes: doc.type === 'pdf' ? doc.inkStrokes || [] : null,
        formData: doc.type === 'pdf' ? doc.formData || {} : null,
        sheetState: doc.type === 'xlsx' && !doc.officeBytes ? doc.sheetState : undefined,
        content: doc.type !== 'pdf' ? (doc.content || '') : null
      };
    });

    return {
      version: 1,
      crashed,
      timestamp: Date.now(),
      activeDocId: state.activeDocId,
      documents
    };
  }

  async saveSession() {
    try {
      const snapshot = this.getSessionSnapshot(true);
      if (window.electronAPI?.saveSession) {
        const result = await window.electronAPI.saveSession(snapshot);
        if (!result?.success) throw new Error(result?.error || 'Recovery journal was not written');
      } else {
        localStorage.setItem('docly_session_journal', JSON.stringify(snapshot));
      }
      this.autosaveWarningShown = false;
    } catch (error) {
      if (!this.autosaveWarningShown) {
        this.autosaveWarningShown = true;
        console.warn('Recovery autosave failed:', error.message);
        this.toasts?.show('Recovery could not save your session. Save your changes manually.', 'warning', 8000);
      }
    }
  }

  saveSessionSync(crashed = false) {
    const snapshot = this.getSessionSnapshot(crashed);
    try {
      localStorage.setItem('docly_session_journal', JSON.stringify(snapshot));
    } catch {}
  }

  async checkCrashRecovery() {
    let session = null;
    if (window.electronAPI && window.electronAPI.getSession) {
      session = await window.electronAPI.getSession();
    }
    if (!session) {
      try {
        const raw = localStorage.getItem('docly_session_journal');
        if (raw) session = JSON.parse(raw);
      } catch {}
    }

    if (session && session.crashed && Array.isArray(session.documents) && session.documents.length > 0) {
      this.showRecoveryPrompt(session);
      return true;
    }
    return false;
  }

  showRecoveryPrompt(session) {
    const listEl = this.modal.querySelector('#session-recovery-list');
    listEl.innerHTML = '';

    session.documents.forEach((d) => {
      const item = document.createElement('div');
      item.style.cssText = `
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 5px 0;
        border-bottom: 1px solid rgba(255,255,255,0.05);
      `;
      const label = document.createElement('div');
      label.style.cssText = 'display: flex; align-items: center; gap: 8px;';
      const type = document.createElement('span');
      type.style.cssText = 'font-size: 10px; font-weight: 700; background: var(--accent-doc); color: #fff; padding: 2px 5px; border-radius: 3px; text-transform: uppercase;';
      type.textContent = d.type;
      const title = document.createElement('span');
      title.style.fontWeight = '500';
      title.textContent = d.title;
      label.append(type, title);

      const status = document.createElement('span');
      status.style.fontSize = '11px';
      status.style.color = d.isModified ? '#ff9800' : '#888';
      status.textContent = `${d.isModified ? 'Unsaved edits' : 'Saved'} • Zoom ${d.zoomLevel}%`;
      item.append(label, status);
      listEl.appendChild(item);
    });

    const recoverBtn = this.modal.querySelector('#session-recover-btn');
    const discardBtn = this.modal.querySelector('#session-recover-discard');
    const closeBtn = this.modal.querySelector('#session-recover-close');

    recoverBtn.onclick = () => {
      this.restoreSession(session);
      this.modal.style.display = 'none';
    };

    discardBtn.onclick = () => {
      this.clearSession();
      this.modal.style.display = 'none';
    };

    closeBtn.onclick = () => {
      this.modal.style.display = 'none';
    };

    this.modal.style.display = 'flex';
  }

  async restoreSession(session, { preserveOrder = false } = {}) {
    if (!session || !Array.isArray(session.documents)) return;

    let restoredCount = 0;
    let failures = 0;
    let active = null;
    const source = [...session.documents];
    if (!preserveOrder) source.sort((a, b) =>
      Number(a.id === session.activeDocId) - Number(b.id === session.activeDocId));
    for (const docData of source) {
      try {
        let doc;
        if (docData.type === 'pdf' || docData.nativeOffice) {
          const file = docData.filePath ? await window.electronAPI?.readFileBytes(docData.filePath) : null;
          const snapshot = docData.officeSnapshot ?? docData.pdfSnapshot ?? docData.sourceSnapshot;
          const bytes = file?.bytes ? new Uint8Array(file.bytes) :
            typeof snapshot === 'string' && snapshot.length <= 6 * 1024 * 1024
              ? Uint8Array.fromBase64(snapshot) : null;
          if (!bytes || !this.reopenDocument) throw new Error('Original file is unavailable');
          doc = await this.reopenDocument(docData, bytes);
          if (!doc) throw new Error('Document could not be restored');
        } else {
          doc = this.tabManager.createDocument(docData.type, docData.title, docData.content, {
            sheetState: docData.sheetState, filePath: docData.filePath
          });
          doc.edits = docData.edits || {};
        }
        doc.scrollPos = docData.scrollPos || 0;
        doc.zoomLevel = docData.zoomLevel || 100;
        doc.workspacePage = docData.workspacePage || null;
        doc.isModified = Boolean(docData.isModified);
        if (docData.id === session.activeDocId) active = doc;
        restoredCount++;
      } catch (error) {
        console.warn('Failed to recover document:', error.message);
        failures++;
      }
    }

    if (preserveOrder && active) this.tabManager.switchDocument(active.id);
    if (!failures) await this.saveSession();
    const notice = failures
      ? `Restored ${restoredCount} document(s). ${failures} could not be recovered. Reopen the original files if available.`
      : `Restored ${restoredCount} document(s) from previous session.`;
    this.toasts?.show(notice, failures ? 'warning' : 'success', 3000);
  }

  async openHistoryCopy(document) {
    if (!document) return;
    const dot = document.title.lastIndexOf('.');
    const title = dot >= 0
      ? document.title.slice(0, dot) + ' (recovered copy)' + document.title.slice(dot)
      : document.title + ' (recovered copy)';
    await this.restoreSession({ documents: [{ ...document, title, filePath: null }], activeDocId: document.id });
  }

  async clearSession() {
    if (window.electronAPI && window.electronAPI.clearSession) {
      await window.electronAPI.clearSession();
    }
    localStorage.removeItem('docly_session_journal');
    if (this.toasts) {
      this.toasts.show('Previous session journal cleared', 'info', 2000);
    }
  }
}
