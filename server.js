const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const port = Number(process.env.DOCLY_WEB_PORT || 3000);
const host = '127.0.0.1';
const root = fs.realpathSync(__dirname);
const publicFiles = new Set(['index.html', 'styles.css', 'sample-pdf.js', 'exporter.js']);
const publicTrees = [
  /^src\/[\w/-]+\.js$/,
  /^vendor\/(?:fontkit|pdf-lib)\.min\.js$/,
  /^assets\/[\w/.-]+\.(?:ico|png|ttf|gz|wasm|js)$/,
  /^node_modules\/pdfjs-dist\/(?:build|cmaps|iccs|standard_fonts|wasm)\/[\w.-]+$/,
  /^node_modules\/tesseract\.js\/dist\/tesseract\.esm\.min\.js$/
];
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf'
};

const server = http.createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  let name;
  try {
    const pathname = decodeURIComponent(request.url.split('?')[0]);
    if (!pathname.startsWith('/') || pathname.includes('\\') ||
        pathname.split('/').some((part) => part === '.' || part === '..' || part.startsWith('.'))) {
      response.writeHead(400).end();
      return;
    }
    name = pathname === '/' ? 'index.html' : pathname.slice(1);
  } catch {
    response.writeHead(400).end();
    return;
  }
  if (!publicFiles.has(name) && !publicTrees.some((pattern) => pattern.test(name))) {
    response.writeHead(404).end();
    return;
  }
  const filename = path.join(root, name);
  try {
    if (await fs.promises.realpath(filename) !== filename || !(await fs.promises.stat(filename)).isFile()) {
      response.writeHead(404).end();
      return;
    }
  } catch {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, {
    'Content-Type': mime[path.extname(filename)] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff'
  });
  if (request.method === 'HEAD') response.end();
  else fs.createReadStream(filename).on('error', () => response.destroy()).pipe(response);
});

server.listen(port, host, () => {
  console.log('Docly server listening at http://' + host + ':' + server.address().port);
});
