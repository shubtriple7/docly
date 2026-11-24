# Docly Desktop Editors Suite

**Docly** is an ONLYOFFICE-grade desktop office editor suite for Windows, built on **Electron**, **PDF.js**, and **pdf-lib**. It combines word processing (DOCX), spreadsheets (XLSX), presentations (PPTX), and pixel-accurate in-place PDF editing with a dedicated Student Study Mode and an offline-first Local AI Layer powered strictly by Ollama.

---

## 1. Key Capabilities

### 1.1 Multi-Format Office Suite
- **Document Editor (DOCX):** Full rich-text authoring with ribbon formatting, paragraph alignment, lists, headings, and tables.
- **Spreadsheet Editor (XLSX):** Formula calculation grid with formula bar, row/column operations, and grid rendering.
- **Presentation Editor (PPTX):** Slide creation, presentation mode, and visual layout editing.
- **PDF In-Place Editor:** Click any existing sentence or table cell in a PDF and edit it directly inline with identical font, weight, size, spacing, and background color.

### 1.2 In-Place PDF Text Editing & Font Resolution
- **Metric-Compatible Font Matching:** Automatically resolves original document fonts to bundled, metric-compatible open fonts:
  - Arial / Helvetica $\to$ `Arimo`
  - Calibri $\to$ `Carlito`
  - Times New Roman $\to$ `Tinos`
  - Courier / Courier New $\to$ `Cousine`
  - Modern Sans $\to$ `Inter`
- **Intelligent Background Color Sampling:** 8-point perimeter canvas sampling dynamically detects whether the page or table cell is light or dark (e.g. navy `#0b111e`), preventing ugly whiteout boxes on dark-mode documents.
- **1px Alignment Guarantee:** Edit overlay inputs match the original text line's baseline and bounding box within $< 1\text{ px}$ across 50%, 100%, 200%, and 300% zoom.
- **Vector PDF Export:** Re-embeds modified text and color-matched background masks directly into output PDFs via `pdf-lib` with 0 pt coordinate drift.

### 1.3 Comprehensive PDF Tools
- **Page Management:** Insert blank pages, delete pages, rotate individual pages ($90^\circ, 180^\circ, 270^\circ$), and reorder pages via drag-and-drop thumbnail drawer.
- **Offline OCR Engine:** Bundled Tesseract.js recognizes text from scanned documents locally without an internet connection and bakes an invisible searchable text layer.
- **AcroForm Flattening:** Interactive form fields (text boxes, checkboxes, radio buttons) are flattened into standard PDF appearance streams.
- **Digital Signatures:** Draw or upload signatures and place them on any page with visual metadata and cryptographic timestamping.
- **Decryption & Recovery:** Decrypts password-protected PDFs and salvages damaged cross-reference (`xref`) tables from truncated files.

### 1.4 Student Study Mode
- **Semantic ISO 32000-1 `/Highlight` Annotations:** Categorize highlights by color and purpose (Concept, 5/10 Marks, Warning/Trap, Formula, Doubt) exported as standard PDF `/Highlight` annotations with `/QuadPoints` 8-tuples.
- **Revision Notes Panel:** Centralized side-drawer collating all highlights and notes sorted by document order or tag category with one-click page navigation.
- **SM-2 Spaced Repetition Flashcards:** Flashcard review deck utilizing the SuperMemo SM-2 spaced repetition algorithm with interval scheduling.
- **AI Practice Quizzes:** Generates 4-choice practice quizzes from document content with immediate answer scoring and AI explanation retry fallback.
- **Past-Paper Exam Analyzer:** Automatically extracts questions, marks (`[5 Marks]`, `[10M]`), and clusters them by university syllabus topics with 100% precision.
- **Pomodoro Study Tracker:** Built-in Focus/Break study timer with status bar pills, restart survival, and native Windows OS notifications.

### 1.5 Local AI Layer (Ollama Only, Zero Cloud)
- **100% Local Inference:** Strictly communicates with local Ollama (`http://127.0.0.1:11434`). Zero cloud APIs, zero tracking, zero external telemetry.
- **Document Chat (Hybrid RAG):** Semantic chunking with BM25 keyword matching and dense cosine embeddings retrieval, cached per document SHA-256 fingerprint.
- **Interactive Citations:** Clicking `[p. X]` citations jumps the viewport to page X and animates a pulsating target highlight box ($< 1\text{ pt}$ delta).
- **Floating Quick-Action Menu:** Context popup appearing over text selections with 9 quick actions (Explain, Simplify, Summarize, Translate, Define, Flashcard, 5-Mark, Sticky Note, Copy).
- **Document-Level Actions:** Map-Reduce full document summary, key terms extractor, and likely exam question generator.

### 1.6 App-Level Polish & Shipping
- **Crash-Safe Session Journal:** Periodic autosave loop (10s, 30s, 60s) records open tabs, scroll positions, zoom, and unsaved edits. Detects unexpected shutdowns and provides a one-click session restore prompt on launch.
- **Command Palette (`Ctrl+K`):** Universal fuzzy search across every command, open document, and application preference with keyboard shortcut badges.
- **4 Complete Themes:** ONLYOFFICE Classic Light, Midnight Charcoal Dark, Sepia Eye-Care, and High Contrast (WCAG AAA yellow-on-black).
- **Keyboard Navigation:** High-contrast `:focus-visible` focus rings throughout the UI and a searchable Keyboard Shortcuts Reference screen (`Ctrl+/` or `F1`).
- **Diagnostic Crash Logger:** Automatically records unhandled exceptions to `userData/logs/crash.log`.

---

## 2. Installation & Running

### 2.1 Windows Installer (NSIS)
Download and execute `dist/Docly-Setup-1.0.0.exe`.
- Installs to `%LOCALAPPDATA%\Programs\Docly Desktop Editors`
- Creates Start Menu and Desktop shortcuts
- Registers Windows file associations for `.pdf`, `.docx`, `.xlsx`, `.pptx` with "Edit in Docly" context menu
- Includes clean uninstaller via Windows Settings / Add or Remove Programs

### 2.2 Portable Build
Execute `dist/Docly-Portable-1.0.0.exe` directly on any 64-bit Windows machine without administrative installation.

### 2.3 Running from Source (Developer Mode)

#### Prerequisites
- Node.js 18+ (tested on Node.js 24.16.0)
- npm 9+
- Optional: Local Ollama daemon for AI features (`ollama serve`)

#### Steps
```powershell
# Clone repository
git clone https://github.com/dripradar/docly.git
cd docly/pdf-reader

# Install dependencies
npm install

# Start desktop application
npm start
```

---

## 3. Architecture & Codebase Map

```
pdf-reader/
├── main.js                  # Electron main process (lifecycle, IPC, window management, menu)
├── preload.js               # Context-isolated secure preload bridge
├── index.html               # Main application shell (hub, ribbon bar, stage, drawers, modals)
├── styles.css               # ONLYOFFICE design system, themes, and accessible focus rings
├── package.json             # Build scripts, dependencies, electron-builder NSIS configuration
├── assets/                  # Bundled open fonts, icons, and offline Tesseract language data
├── src/
│   ├── index.js             # Central DoclyApp coordinator and command registry wiring
│   ├── core/
│   │   ├── command-registry.js # Universal command palette registry (89+ audited commands)
│   │   ├── event-bus.js        # Decoupled pub/sub event bus
│   │   ├── session-manager.js  # Crash-safe journal, autosave loop & startup recovery prompt
│   │   ├── store.js            # Reactive application state store with Undo/Redo history
│   │   ├── study-store.js      # Atomic persistence to userData with SHA-256 fingerprinting
│   │   └── tab-manager.js      # Multi-document tab lifecycle and active switching
│   ├── viewer/
│   │   ├── pdf-viewer.js       # Hi-DPI PDF.js rendering engine and page virtualization
│   │   ├── thumbnail-drawer.js # Left thumbnail strip with drag-and-drop page reordering
│   │   └── zoom-controller.js  # Device pixel ratio scaling (50% to 300%) with viewport lock
│   ├── pdf-editor/
│   │   ├── annotation-manager.js # Sticky notes, freehand ink, whiteout masks
│   │   ├── color-sampler.js      # 8-point perimeter canvas color sampling
│   │   ├── find-replace.js       # In-document search and match cycling
│   │   ├── font-resolver.js      # Metric-compatible PostScript font matcher
│   │   ├── form-engine.js        # AcroForm rendering and vector appearance flattening
│   │   ├── metric-matcher.js     # Character spacing and line width synchronizer
│   │   ├── ocr-engine.js         # Offline Tesseract.js optical character recognition
│   │   ├── page-manager.js       # Page insert, delete, rotate, and reorder operations
│   │   ├── pdf-decryptor.js      # Password decryption and extraction engine
│   │   ├── pdf-recovery.js       # Corrupted xref salvage and table rebuild
│   │   ├── signature-manager.js  # Digital signature capture and placement
│   │   └── text-engine.js        # Bounding box hit-testing and in-place editing overlays
│   ├── exporter/
│   │   ├── pdf-exporter.js       # pdf-lib vector export with ISO 32000-1 /Highlight annotations
│   │   └── shared-render.js      # Common canvas rendering utilities
│   ├── study/
│   │   ├── past-paper-analyzer.js # Question bank extractor, TF-IDF topic clustering & editor
│   │   ├── quiz-engine.js         # 4-choice quiz generator & SM-2 flashcard reviewer
│   │   ├── revision-panel.js      # Centralized study notes drawer and markdown/PDF exporter
│   │   ├── study-manager.js       # Semantic highlight coordinator with rotation matrix
│   │   └── study-tracker.js       # Pomodoro timer with OS notifications & reading progress
│   ├── ai/
│   │   ├── ai-router.js           # Ollama chat orchestrator, Map-Reduce & citation animator
│   │   ├── document-indexer.js    # Hybrid RAG engine (BM25 + cosine embeddings) with cache
│   │   ├── floating-menu.js       # 9-action selection context menu with zero emojis
│   │   └── ollama-client.js       # Local HTTP client with NDJSON streaming & abort control
│   ├── ui/
│   │   ├── about-modal.js         # Version, runtime diagnostics, and privacy badge modal
│   │   ├── command-palette.js     # Ctrl+K modal with fuzzy search over commands, files, settings
│   │   ├── hub-view.js            # ONLYOFFICE start hub (recents, templates, create cards)
│   │   ├── ribbon-bar.js          # Multi-tab ribbon navigation (Home, Insert, Layout, PDF Tools)
│   │   ├── settings-dialog.js     # Preferences manager (themes, autosave, default font, AI)
│   │   ├── shortcuts-modal.js     # Keyboard shortcuts reference screen with live search
│   │   ├── spreadsheet-grid.js    # XLSX calculation grid
│   │   └── toast-manager.js       # Non-blocking visible notification toasts
│   ├── docx-editor/               # Rich-text DOCX word processor
│   └── presentation/              # PPTX slide deck presentation editor
├── tests/                         # Playwright and Electron automated test suites (Phases 1 - 5)
└── docs/
    ├── cloud-sync.md              # Proposed E2EE cloud sync architecture specification
    ├── feature-audit.md           # 100% interactive element command registry audit
    └── test-report.md             # Automated test gate matrix and verification status
```

---

## 4. Keyboard Shortcuts Reference

| Shortcut | Action | Category |
|---|---|---|
| `Ctrl+K` | Open Command Palette (Fuzzy Search) | Global |
| `Ctrl+O` | Open Document File | File |
| `Ctrl+S` | Save / Export Document | File |
| `Ctrl+N` | New Word Document (DOCX) | File |
| `Ctrl+Shift+N` | New Spreadsheet (XLSX) | File |
| `Ctrl+W` | Close Current Document Tab | File |
| `Ctrl+,` | Open Application Preferences | Settings |
| `Ctrl+/` or `F1` | Open Keyboard Shortcuts Reference | Help |
| `Ctrl+F` | Find and Replace in Document | Navigation |
| `Ctrl+G` | Jump to Specific Page | Navigation |
| `Ctrl +` / `Ctrl -` | Zoom Viewport In / Out | Zoom |
| `Ctrl+0` | Fit Document to Page Width | Zoom |
| `Ctrl+1` | Actual Size (100% Zoom) | Zoom |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo Last Action | Edit |
| `Ctrl+H` | Add Semantic Highlight to Selection | Study |
| `Ctrl+M` | Insert Sticky Note on Page | Annotations |
| `Ctrl+Shift+A` | Toggle Ollama AI Assistant Drawer | AI |
| `Ctrl+Shift+R` | Toggle Revision Notes Panel | Study |
| `Ctrl+Shift+Q` | Generate Practice Quiz | Study |
| `Ctrl+Shift+P` | Open Past-Paper Exam Analyzer | Study |
| `Ctrl+Shift+F` | Start SM-2 Spaced Flashcard Review | Study |
| `F11` | Toggle Fullscreen Mode | Window |

---

## 5. Automated Testing & Verification

Docly enforces an automated verification gate across all phases:

```powershell
# Run individual test suites
npm run test:phase1       # In-place text editing, font resolution & vector export
npm run test:hidpi        # Hi-DPI viewport scaling, DPR handling & SSIM image quality
npm run test:phase2       # PDF tools (OCR, forms, signatures, page management)
npm run test:phase2.5     # Decryption, corrupt recovery & 100% command audit
npm run test:phase3       # Study mode highlights, revision panel, flashcards & timer
npm run test:phase3.5     # ISO 32000-1 QuadPoints annotations & past-paper analyzer
npm run test:phase4       # Local Ollama AI, hybrid RAG, citations & zero cloud privacy
npm run test:phase5       # Sessions, fuzzy command palette, 4 themes, packaging & shipping
```

---

## 6. Strict Privacy & Local-Only Guarantees

Docly operates under a strict privacy contract:
- **Zero Cloud AI:** AI queries are processed strictly on your local machine using Ollama (`http://127.0.0.1:11434`).
- **Zero External Network Requests:** Electron network interceptors assert that zero outbound requests leave localhost.
- **Zero Remote Font Dependencies:** All font metrics and glyphs are bundled locally in `assets/fonts/`.
- **Zero Silent Failures:** All errors and operations emit visible notification toasts.
- **Zero Emojis:** The interface strictly utilizes accessible, crisp SVG iconography.

---

## 7. License

Docly Desktop Editors Suite is licensed under the **MIT License**.
