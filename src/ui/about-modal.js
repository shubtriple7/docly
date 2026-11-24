/**
 * Docly About Modal
 * Displays application build information, version numbers, and runtime diagnostics.
 */

export class AboutModal {
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.modal = null;
    this.isOpen = false;
  }

  async init() {
    this.modal = document.getElementById('about-docly-modal');
    if (!this.modal) return;

    this.bindEvents();
    await this.loadAppInfo();
  }

  bindEvents() {
    this.modal.querySelector('#about-modal-close')?.addEventListener('click', () => this.close());
    this.modal.querySelector('#about-modal-ok')?.addEventListener('click', () => this.close());
    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.close();
    });

    if (this.eventBus) {
      this.eventBus.on('about:open', () => this.open());
      this.eventBus.on('about:close', () => this.close());
    }

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) {
        this.close();
      }
    });
  }

  async loadAppInfo() {
    let info = null;
    if (window.electronAPI && window.electronAPI.getAppInfo) {
      info = await window.electronAPI.getAppInfo();
    }

    if (info) {
      const elVer = this.modal.querySelector('#about-electron-ver');
      const chVer = this.modal.querySelector('#about-chrome-ver');
      const noVer = this.modal.querySelector('#about-node-ver');

      if (elVer && info.electron) elVer.textContent = info.electron;
      if (chVer && info.chrome) chVer.textContent = info.chrome;
      if (noVer && info.node) noVer.textContent = info.node;
    }
  }

  open() {
    this.isOpen = true;
    this.modal.style.display = 'flex';
  }

  close() {
    this.isOpen = false;
    this.modal.style.display = 'none';
  }
}
