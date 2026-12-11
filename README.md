# Docly

Docly is a Windows desktop app for editing PDFs and studying from them. It combines PDF.js rendering, pdf-lib export, local English OCR, and study tools in an Electron workspace.

![Docly with the sample PDF open and the PDF editing ribbon visible](docs/demo/pdf-editor.png)

## Run from source

Use Windows x64 with Node.js 24 and npm.

```powershell
git clone https://github.com/shubtriple7/docly.git
cd docly
npm ci
npm start
```

## Try the PDF editor

1. Download the [sample PDF](docs/demo/docly-sample.pdf) and open it in Docly.
2. On the **PDF Tools** tab, select **Edit PDF Text**, click a line, type a change, and press **Enter**.
3. Open **File → Save As / Export** to save a copy. Reopen the exported PDF to inspect the result.

The sample is generated from the same synthetic PDF fixture used by the editing tests.

## What the app supports

- Edit supported PDF text, annotate pages, fill standard AcroForms, reorder pages, and export a copy. Drawn signatures are visual marks.
- Run English OCR on scanned PDFs and use PDF highlights, notes, and flashcards to review study material.
- Use optional local Ollama models for document chat and quiz generation. The editor runs without Ollama.
- Create basic DOCX and single-sheet XLSX drafts. External Office files open in limited previews. See the [format support matrix](docs/support-matrix.md) and [known issues](KNOWN_ISSUES.md).

## How it works

[PDF.js rendering](src/viewer/pdf-viewer.js) provides the viewport and extracted text geometry. The [text editor](src/pdf-editor/text-engine.js) uses that geometry to place editable overlays. On export, the [PDF exporter](src/exporter/pdf-exporter.js) draws the replacement text and a background mask into the output PDF. Text replacement is unsuitable for redaction because the original PDF content may remain recoverable.

The [Electron main process](main.js) manages windows and native file operations. The [preload bridge](preload.js) exposes the desktop operations used by the renderer. The [session manager](src/core/session-manager.js) journals workspace state for recovery.

## Verify and build

```powershell
npm run lint
npm test
npm run dist
```

To run only the PDF editing and tools suites, use `npm test -- phase1-tests.js phase2-tests.js`. The test runner creates isolated test profiles and writes diagnostics under `dist/test-artifacts/`.

On Windows x64, `npm run dist` creates unsigned installer and portable executables under `dist/`.

## License

Docly source is [MIT licensed](LICENSE). Bundled third-party components retain their own licenses. See [third-party notices](THIRD_PARTY_NOTICES.md).
