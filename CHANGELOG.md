# Changelog

All notable changes to Docly will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.4.0] - 2026-11-24 - Hi-DPI Rendering, Crisp Zoom & Pitch Preservation
### Added
- Hi-DPI device-pixel canvas rasterization: scales backing buffer by `window.devicePixelRatio` (1.0, 1.25, 1.5, 2.0) with exact whole-integer CSS dimensions, eliminating blurry canvas upsampling.
- Multi-display resolution listener: automatically tracks DPI changes via `window.matchMedia('(resolution: ...)')` and re-registers the query after each display transition to re-render visible pages at the new resolution.
- Dynamic zoom re-rendering: eliminates permanent CSS transform scaling on `#paper-viewport`, re-rendering sharp page canvases on zoom changes with anchor preservation (viewport center or mouse cursor coordinates).
- Smooth gesture instant feedback: allows temporary CSS scaling during Ctrl+wheel/pinch gestures, replacing it with a crisp raster canvas within 150ms of gesture settlement with zero residual CSS transform.
- Memory virtualization & limits: bounds active page renders to a visible window ($\pm 1$ page window) and drops GPU backing stores (`width = 0, height = 0`) when pages leave the window; clamps canvases against a 16384px/64MP ceiling.
- Retina thumbnail generator: renders thumbnail previews at $2\times$ display resolution (`dpr = 2.0`) for crisp high-density thumbnail previews.
- True paragraph baseline pitch preservation: captures original baseline-to-baseline pitch (14.0 pt) in `text-engine.js` and applies it in `reflowParagraph()` with $< 0.1\text{ pt}$ deviation.
- Hi-DPI acceptance test suite (`tests/hidpi-tests.js`): 6/6 passing tests covering DPR emulation (1.0, 1.25, 1.5, 2.0), Laplacian edge sharpness ($>20$), gesture CSS scale removal, baseline pitch preservation, memory virtualization, and automated screenshot verification.

## [0.3.0] - 2026-11-24 - Phase 1 Pixel-Accurate PDF Text Editing
### Added
- Bundled offline metric-compatible open fonts in `/assets/fonts` (Tinos, Arimo, Carlito, Caladea, Cousine) with `@font-face` rules. Zero external Google Fonts dependencies in editing or export paths.
- PostScript font resolver (`FontResolver`): strips 6-letter subset prefixes (`ABCDEF+`), extracts real PostScript names from `page.commonObjs` and `textContent.styles`, maps to metric fonts with exact Serif/Sans/Mono fallback class (never defaults blindly to UI font).
- Metric matching engine (`MetricMatcher`): off-screen canvas text measurement, micro-scaling (<1%), dynamic letter-spacing, and sub-pixel baseline alignment (`ascent * fontSizePx`).
- High-contrast dominant pixel cluster color sampler (`ColorSampler`): accurately detects background and text colors in both dark-mode and light-mode documents (eliminating white boxes).
- Shared WYSIWYG rendering pipeline (`renderEditedRun`): unified function used by both on-screen DOM/canvas preview and pdf-lib exporter with `@pdf-lib/fontkit` TTF embedding.
- Paragraph reflow engine: detects paragraph blocks by consistent left margins and line-heights, rewraps lines upon expansion, pushes subsequent lines downward, and flags overflow.
- Full-featured global Find & Replace (`FindReplaceController`): case-sensitive, whole-word, and regex options with match navigation and font-preserving Replace and Replace All.
- Phase 1 automated acceptance test suite (`tests/phase1-tests.js`): 7/7 passing tests covering dark-mode sampling, 5 line types zero-change parity, 50%/100%/200% zoom alignment, serif headline editing, paragraph reflow, global find-and-replace, and pdf-lib export roundtrip.

## [0.2.0] - 2026-11-24 - Phase 0 Architecture Cleanup
### Added
- Split monolithic engine into modular ES modules:
  - `/src/core` (app state, event bus, tab manager, command registry)
  - `/src/viewer` (PDF.js rendering, zoom, scroll, thumbnails)
  - `/src/pdf-editor` (text engine, font resolver, color sampler, masks)
  - `/src/exporter` (pdf-lib export, shared render functions)
  - `/src/study` (highlights, flashcards, quiz, analyzer, timer)
  - `/src/ai` (provider router, chat, selection tools)
  - `/src/ui` (hub, ribbon, drawers, command palette, toasts, settings)
- Central state store (`Store`) with 100-step undo/redo action history stack.
- Visual regression harness (`VisualRegressionHarness`) using Electron NativeImage bitmap comparison.
- Headless automated test suite verifying all 12 core features, undo/redo, and visual regression (14/14 tests passing).
- Clean ESLint and Prettier formatting pipeline.

### [0.1.0] - 2026-11-24
#### Added
- ONLYOFFICE DesktopEditors interface with Hub (Start Page) and Workspace view screens.
- Multi-document tab strip with DOCX, XLSX, PPTX, and PDF type-aware tabs and styling.
- Complete Office ribbon bar with Home, Insert, Layout, Review, View, PDF Tools, and AI & Plugins tabs.
- Horizontal measurement ruler positioned directly below ribbon bar with zero overlap.
- Full spreadsheet engine with formula evaluation (`=SUM`, `=AVERAGE`).
- Native Windows Desktop integration (Electron desktop app, `Docly.lnk` shortcut with icon, file context menus).
- Initial PDF.js rendering with in-place text overlay and color sampling.
