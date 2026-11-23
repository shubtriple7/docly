/**
 * Docly Command Registry
 * Central registry of all executable actions with keybindings, categories and labels.
 */

export class CommandRegistry {
  constructor() {
    this.commands = new Map();
    this.keybindings = new Map();
  }

  register(id, { name, category = 'General', shortcut = null, run, icon = null }) {
    if (!id || typeof run !== 'function') {
      throw new Error(`Command "${id}" must provide an ID and a run function.`);
    }

    const command = { id, name, category, shortcut, run, icon };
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

  execute(id, ...args) {
    const cmd = this.commands.get(id);
    if (!cmd) {
      console.warn(`Command "${id}" not found in registry.`);
      return false;
    }
    try {
      return cmd.run(...args);
    } catch (err) {
      console.error(`Error executing command "${id}":`, err);
      return false;
    }
  }

  getAll() {
    return Array.from(this.commands.values());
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

  handleKeyEvent(e) {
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
      this.execute(commandId);
      return true;
    }
    return false;
  }
}

export const globalCommandRegistry = new CommandRegistry();
