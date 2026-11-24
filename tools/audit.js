const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf-8');

const buttons = [];
const btnRegex = /<button\b([^>]*)>([\s\S]*?)<\/button>/gi;
let match;
while ((match = btnRegex.exec(html)) !== null) {
  const attrs = match[1];
  const inner = match[2].replace(/<[^>]+>/g, '').trim();
  const idMatch = attrs.match(/id=["']([^"']+)["']/);
  const classMatch = attrs.match(/class=["']([^"']+)["']/);
  const titleMatch = attrs.match(/title=["']([^"']+)["']/);
  const dataRibbon = attrs.match(/data-ribbon=["']([^"']+)["']/);
  const dataCreate = attrs.match(/data-create-type=["']([^"']+)["']/);
  const dataNav = attrs.match(/data-nav-tab=["']([^"']+)["']/);
  const dataFile = attrs.match(/data-file-tab=["']([^"']+)["']/);

  buttons.push({
    id: idMatch ? idMatch[1] : null,
    className: classMatch ? classMatch[1] : '',
    title: titleMatch ? titleMatch[1] : '',
    text: inner,
    dataRibbon: dataRibbon ? dataRibbon[1] : null,
    dataCreate: dataCreate ? dataCreate[1] : null,
    dataNav: dataNav ? dataNav[1] : null,
    dataFile: dataFile ? dataFile[1] : null,
  });
}

const selects = [];
const selRegex = /<select\b([^>]*)>([\s\S]*?)<\/select>/gi;
while ((match = selRegex.exec(html)) !== null) {
  const attrs = match[1];
  const idMatch = attrs.match(/id=["']([^"']+)["']/);
  selects.push({ id: idMatch ? idMatch[1] : null });
}

const inputs = [];
const inputRegex = /<input\b([^>]*)>/gi;
while ((match = inputRegex.exec(html)) !== null) {
  const attrs = match[1];
  const idMatch = attrs.match(/id=["']([^"']+)["']/);
  const typeMatch = attrs.match(/type=["']([^"']+)["']/);
  inputs.push({
    id: idMatch ? idMatch[1] : null,
    type: typeMatch ? typeMatch[1] : 'text'
  });
}

console.log(JSON.stringify({
  totalButtons: buttons.length,
  buttonsWithId: buttons.filter(b => b.id),
  buttonsWithoutId: buttons.filter(b => !b.id),
  selects,
  inputs: inputs.filter(i => i.id)
}, null, 2));
