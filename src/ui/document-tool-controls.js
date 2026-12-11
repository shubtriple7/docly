export function element(tag, text, parent) {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  parent?.appendChild(item);
  return item;
}

export function button(text, parent, action) {
  const item = element('button', text, parent);
  item.type = 'button';
  item.className = 'workspace-button';
  item.addEventListener('click', action);
  return item;
}

export function field(parent, label, control) {
  const item = element('label', label, parent);
  item.appendChild(control);
  return control;
}
