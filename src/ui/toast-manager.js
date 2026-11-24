/**
 * Docly Toast Notification Manager
 * Surfaces clear, accessible, visible toast banners for errors, warnings, and success messages.
 */

export class ToastManager {
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.container = null;
    this.ensureContainer();

    this.eventBus.on('toast:show', (payload) => {
      if (typeof payload === 'string') {
        this.show(payload);
      } else {
        this.show(payload.message, payload.type || 'info', payload.duration || 4000);
      }
    });
  }

  ensureContainer() {
    this.container = document.getElementById('docly-toast-container');
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.id = 'docly-toast-container';
      this.container.style.cssText = `
        position: fixed;
        bottom: 24px;
        right: 24px;
        z-index: 10000;
        display: flex;
        flex-direction: column;
        gap: 8px;
        pointer-events: none;
      `;
      document.body.appendChild(this.container);
    }
  }

  show(message, type = 'info', duration = 4000) {
    this.ensureContainer();

    const toast = document.createElement('div');
    toast.className = `docly-toast docly-toast-${type}`;

    const bgColors = {
      info: '#2563eb',
      success: '#16a34a',
      warning: '#d97706',
      error: '#dc2626'
    };

    const icons = {
      info: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
      success:
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>',
      warning:
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
      error:
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>'
    };

    toast.style.cssText = `
      background: ${bgColors[type] || bgColors.info};
      color: #ffffff;
      padding: 10px 16px;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 500;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
      display: flex;
      align-items: center;
      gap: 10px;
      pointer-events: auto;
      opacity: 0;
      transform: translateY(10px);
      transition: opacity 0.2s ease, transform 0.2s ease;
      max-width: 380px;
    `;

    toast.innerHTML = `
      <span>${icons[type] || icons.info}</span>
      <span style="flex: 1;">${escapeHtml(message)}</span>
      <button style="color: rgba(255,255,255,0.7); font-size: 16px; line-height: 1; padding: 2px;" aria-label="Dismiss notification">×</button>
    `;

    toast.querySelector('button').addEventListener('click', () => toast.remove());
    this.container.appendChild(toast);

    // Animate in
    requestAnimationFrame(() => {
      toast.style.opacity = '1';
      toast.style.transform = 'translateY(0)';
    });

    // Auto dismiss
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      setTimeout(() => toast.remove(), 250);
    }, duration);
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
