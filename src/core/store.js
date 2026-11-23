/**
 * Docly State Store
 * Single source of truth with robust undo/redo history for all editor actions.
 */

export class Store {
  constructor(initialState = {}) {
    this.state = {
      currentView: 'hub', // 'hub' | 'editor'
      theme: 'light', // 'light' | 'midnight' | 'sepia' | 'dark'
      isDarkModeCanvas: false,
      zoomLevel: 100,
      activePdfTool: 'edit', // 'edit' | 'highlight' | 'draw'
      inkColor: '#ff2d55',
      highlightColor: '#ffeb3b',
      activeDocId: null,
      documents: [],
      ...initialState
    };

    this.listeners = new Set();
    this.history = {
      past: [],
      future: []
    };
    this.maxHistory = 100;
  }

  getState() {
    return this.state;
  }

  setState(partial, actionName = 'UPDATE_STATE') {
    const prevState = { ...this.state };
    this.state = { ...this.state, ...partial };
    this.notify(actionName, prevState);
  }

  /**
   * Push an undoable action to history.
   * @param {Object} action
   * @param {string} action.description - Human-readable label for undo
   * @param {Function} action.undo - Reverts the action
   * @param {Function} action.redo - Re-applies the action
   */
  pushAction(action) {
    if (!action || typeof action.undo !== 'function' || typeof action.redo !== 'function') {
      console.warn('Action must have undo and redo functions:', action);
      return;
    }

    this.history.past.push(action);
    if (this.history.past.length > this.maxHistory) {
      this.history.past.shift();
    }
    this.history.future = []; // Clear redo stack on new action
    this.notify('HISTORY_CHANGE');
  }

  canUndo() {
    return this.history.past.length > 0;
  }

  canRedo() {
    return this.history.future.length > 0;
  }

  undo() {
    if (!this.canUndo()) return false;
    const action = this.history.past.pop();
    try {
      action.undo();
      this.history.future.push(action);
      this.notify('UNDO', action);
      return true;
    } catch (err) {
      console.error('Undo failed:', err);
      return false;
    }
  }

  redo() {
    if (!this.canRedo()) return false;
    const action = this.history.future.pop();
    try {
      action.redo();
      this.history.past.push(action);
      this.notify('REDO', action);
      return true;
    } catch (err) {
      console.error('Redo failed:', err);
      return false;
    }
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify(actionName, meta = null) {
    this.listeners.forEach((listener) => {
      try {
        listener(this.state, actionName, meta);
      } catch (err) {
        console.error('Store listener error:', err);
      }
    });
  }

  clearHistory() {
    this.history.past = [];
    this.history.future = [];
    this.notify('HISTORY_CHANGE');
  }
}

export const globalStore = new Store();
