/**
 * Docly Command Registry
 * Central registry of all executable actions with keybindings, categories,
 * document-type support, enabled states, disabled reasons, and automatic UI binding.
 */

export class CommandRegistry {
  constructor() {
    this.commands = new Map();
    this.keybindings = new Map();
    this.boundElements = new Map(); // element -> commandId
  }

  register(id, {
    name,
    label = null,
    category = 'General',
    shortcut = null,
    icon = null,
    supportedTypes = ['all'],
    enabled = () => true,
    disabledReason = 'Not supported for this document type',
    run,
    undoable = false
  }) {
    if (!id || typeof run !== 'function') {
      throw new Error(`Command "${id}" must provide an ID and a run function.`);
    }

    const command = {
      id,
      name: label || name || id,
      label: label || name || id,
      category,
      shortcut,
      icon,
      supportedTypes,
      enabled,
      disabledReason,
      run,
      undoable
    };

    this.commands.set(id, command);

    if (shortcut) {
      this.keybindings.set(this.normalizeShortcut(shortcut), id);
    }
    return () => this.unregister(id);
  }

  unregister(id) {
    const cmd = this.commands.get(id);
    if (cmd && cmd.shortcut) {
      this.keybindings.delete(this.normalizeShortcut(cmd.shortcut));
    }
    this.commands.delete(id);
  }

  get(id) {
    return this.commands.get(id) || null;
  }

  isUnavailableInPreview(cmd, context) {
    return Boolean(context.activeDoc?.officeBytes) &&
      (!['File', 'Help'].includes(cmd.category) || cmd.id.startsWith('file.export-'));
  }

  getDisabledReason(cmd, context) {
    if (this.isUnavailableInPreview(cmd, context)) {
      return 'This file is open in a read-only preview. Use Save for an unchanged copy.';
    }
    return typeof cmd.disabledReason === 'function' ? cmd.disabledReason(context) : cmd.disabledReason;
  }

  isCommandEnabled(cmd, context = {}) {
    if (!cmd) return false;
    if (this.isUnavailableInPreview(cmd, context)) return false;
    if (
      context.activeDoc &&
      Array.isArray(cmd.supportedTypes) &&
      !cmd.supportedTypes.includes('all') &&
      !cmd.supportedTypes.includes(context.activeDoc.type)
    ) {
      return false;
    }
    return typeof cmd.enabled === 'function' ? cmd.enabled(context) : true;
  }

  execute(id, context = {}) {
    const cmd = this.commands.get(id);
    if (!cmd) {
      console.warn(`Command "${id}" not found in registry.`);
      return false;
    }

    const resolvedContext =
      typeof window !== 'undefined' &&
      window.docly &&
      typeof window.docly.getExecutionContext === 'function'
        ? window.docly.getExecutionContext(context)
        : context;

    if (!this.isCommandEnabled(cmd, resolvedContext)) {
      const reason = this.getDisabledReason(cmd, resolvedContext);
      if (resolvedContext.toasts) {
        resolvedContext.toasts.show(reason || 'Action not available.', 'warning');
      }
      return false;
    }

    try {
      const result = cmd.run(resolvedContext);
      return result !== false;
    } catch (err) {
      console.error(`Error executing command "${id}":`, err);
      if (resolvedContext.toasts) {
        resolvedContext.toasts.show(`Error: ${err.message}`, 'error');
      }
      return false;
    }
  }

  bindButton(elementOrId, commandId) {
    const el = typeof elementOrId === 'string'
      ? document.getElementById(elementOrId)
      : elementOrId;
    if (!el) return;

    this.boundElements.set(el, commandId);
    el.dataset.command = commandId;

    el.addEventListener('click', (e) => {
      e.preventDefault();
      const appContext =
        typeof window !== 'undefined' &&
        window.docly &&
        typeof window.docly.getExecutionContext === 'function'
          ? window.docly.getExecutionContext()
          : {};
      this.execute(commandId, appContext);
    });
  }

  updateUI(context = {}) {
    this.boundElements.forEach((commandId, el) => {
      const cmd = this.commands.get(commandId);
      if (!cmd) return;

      const isEnabled = this.isCommandEnabled(cmd, context);
      if (isEnabled) {
        el.removeAttribute('disabled');
        el.removeAttribute('aria-disabled');
        el.classList.remove('disabled');
        const shortcutHint = cmd.shortcut ? ` (${cmd.shortcut.toUpperCase()})` : '';
        el.title = `${cmd.name}${shortcutHint}`;
      } else {
        el.setAttribute('disabled', 'true');
        el.setAttribute('aria-disabled', 'true');
        el.classList.add('disabled');
        const reason = this.getDisabledReason(cmd, context);
        el.title = reason || 'Not available for this document type';
      }
    });
  }

  getAll() {
    return Array.from(this.commands.values());
  }

  getAllCommands() {
    return this.getAll();
  }

  search(query) {
    if (!query || !query.trim()) return this.getAll();
    const q = query.toLowerCase().trim();
    return this.getAll().filter(
      (cmd) =>
        cmd.name.toLowerCase().includes(q) ||
        cmd.category.toLowerCase().includes(q) ||
        (cmd.shortcut && cmd.shortcut.toLowerCase().includes(q))
    );
  }

  normalizeShortcut(str) {
    return str
      .toLowerCase()
      .replace(/ctrl/g, 'ctrl')
      .replace(/command|cmd/g, 'ctrl')
      .replace(/\s+/g, '')
      .split('+')
      .sort()
      .join('+');
  }

  handleKeyEvent(e, context = {}) {
    const parts = [];
    if (e.ctrlKey || e.metaKey) parts.push('ctrl');
    if (e.altKey) parts.push('alt');
    if (e.shiftKey) parts.push('shift');

    const key = e.key.toLowerCase();
    if (!['control', 'meta', 'alt', 'shift'].includes(key)) {
      parts.push(key);
    }

    if (parts.length === 0) return false;
    const keyCombo = parts.sort().join('+');
    const commandId = this.keybindings.get(keyCombo);

    if (commandId) {
      e.preventDefault();
      return this.execute(commandId, context);
    }
    return false;
  }
}

export const globalCommandRegistry = new CommandRegistry();

