# Changelog

All notable changes to Docly will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
