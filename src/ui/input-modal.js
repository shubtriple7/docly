/**
 * Docly CSP-Safe Modal Prompt Helper
 * Replaces unsupported browser window.prompt() calls inside Electron renderer.
 */

export function showInputModal({
  title = 'Input Required',
  label = 'Value:',
  placeholder = '',
  defaultValue = '',
  confirmText = 'OK'
} = {}) {
  return new Promise((resolve) => {
    const existing = document.getElementById('docly-input-modal');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'docly-input-modal';
    overlay.className = 'docly-modal-overlay';
    overlay.style.cssText =
      'position: fixed; inset: 0; background: rgba(0,0,0,0.55); display: flex; align-items: center; justify-content: center; z-index: 10050;';

    const card = document.createElement('div');
    card.className = 'docly-modal-card';
    card.style.cssText =
      'width: 420px; max-width: 92vw; background: var(--sheet-bg, #ffffff); color: var(--text-dark, #1f2937); border: 1px solid var(--ribbon-border, #d9dbe0); border-radius: 8px; padding: 18px 20px; box-shadow: 0 14px 38px rgba(0,0,0,0.3); font-family: inherit;';

    const header = document.createElement('div');
    header.style.cssText = 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;';
    const heading = document.createElement('h3');
    heading.style.cssText = 'margin: 0; font-size: 15px; font-weight: 600;';
    heading.textContent = title;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.style.cssText = 'background: none; border: none; color: inherit; font-size: 18px; cursor: pointer;';
    header.append(heading, closeBtn);

    const fieldLabel = document.createElement('label');
    fieldLabel.style.cssText = 'display: block; font-size: 12px; color: var(--text-muted, #6b7280); margin-bottom: 6px;';
    fieldLabel.textContent = label;

    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = placeholder;
    input.value = defaultValue == null ? '' : String(defaultValue);
    input.style.cssText =
      'width: 100%; box-sizing: border-box; padding: 8px 10px; font-size: 13px; border: 1px solid var(--ribbon-border, #cbd5e1); border-radius: 4px; background: var(--stage-bg, #f8fafc); color: var(--text-dark, #111827); outline: none;';

    const actions = document.createElement('div');
    actions.style.cssText = 'display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px;';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn-subtle';
    cancelBtn.textContent = 'Cancel';
    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.style.cssText =
      'padding: 6px 16px; border-radius: 4px; font-size: 13px; font-weight: 600; background: var(--accent-doc, #446995); border: none; color: #fff; cursor: pointer;';
    okBtn.textContent = confirmText;
    actions.append(cancelBtn, okBtn);

    card.append(header, fieldLabel, input, actions);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    const finish = (val) => {
      overlay.remove();
      resolve(val);
    };

    closeBtn.addEventListener('click', () => finish(null));
    cancelBtn.addEventListener('click', () => finish(null));
    okBtn.addEventListener('click', () => finish(input.value));
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) finish(null);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        finish(input.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish(null);
      }
    });

    input.focus();
    input.select();
  });
}
