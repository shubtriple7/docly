# Docly Interactive Feature Audit

**Date**: 2026-11-24  
**Scope**: Full application inventory of native menus, title bar, hub, ribbon tabs (Home, Insert, Layout, Review, View, PDF Tools, AI & Plugins), drawers, status bar, and dialogs across document types: **DOCX**, **XLSX**, **PPTX**, and **PDF**.

---

## 1. Native Menu Bar & Title Bar

| Element / Action ID | UI Location | Expected Behavior | Initial Status | Target Implementation |
| :--- | :--- | :--- | :--- | :--- |
| `menu.file.new-doc` | App Menu > File | Creates new DOCX tab and shows editor | Works | `TabManager.createDocument('docx')` |
| `menu.file.new-sheet` | App Menu > File | Creates new XLSX tab and shows spreadsheet | Works | `TabManager.createDocument('xlsx')` |
| `menu.file.new-pres` | App Menu > File | Creates new PPTX tab and shows presentation | Broken | `TabManager.createDocument('pptx')` with slide stage |
| `menu.file.new-pdf` | App Menu > File | Creates new blank PDF editor tab | Partial | Creates PDF tab with initial blank page |
| `menu.file.open` | App Menu > File | Prompts open file dialog, loads document | Works | `openFileDialogPrompt()` |
| `menu.file.save` | App Menu > File | Saves active document to disk / exports | Works | `saveActiveDocument()` |
| `menu.file.preferences` | App Menu > File | Opens Preferences modal dialog | Partial | `SettingsDialog.open()` |
| `menu.edit.undo` | App Menu > Edit | Reverts last operation in state store | Works | `store.undo()` |
| `menu.edit.redo` | App Menu > Edit | Reapplies reverted operation | Works | `store.redo()` |
| `menu.edit.cut` | App Menu > Edit | Cuts selection to clipboard | Works | Native clipboard |
| `menu.edit.copy` | App Menu > Edit | Copies selection to clipboard | Works | Native clipboard |
| `menu.edit.paste` | App Menu > Edit | Pastes from clipboard | Works | Native clipboard |
| `menu.view.zoom-in` | App Menu > View | Increases zoom scale by step | Works | `ZoomController.zoomIn()` |
| `menu.view.zoom-out` | App Menu > View | Decreases zoom scale by step | Works | `ZoomController.zoomOut()` |
| `menu.view.zoom-reset` | App Menu > View | Resets zoom scale to 100% | Works | `ZoomController.resetZoom()` |
| `menu.view.toggle-thumbs` | App Menu > View | Toggles left navigation sidebar | Partial | `toggleLeftNav()` |
| `menu.ai.toggle` | App Menu > Docly AI | Opens right AI drawer | Works | `toggleAiDrawer()` |
| `menu.help.about` | App Menu > Help | Displays About Docly dialog | Works | Electron message box |
| `btn-back-to-hub` | Titlebar Left | Returns to Hub view | Works | `showHub()` |
| `btn-new-tab` | Titlebar Tabs | Adds new document tab | Works | Opens new document |
| `qa-save-btn` | Titlebar QA | Quick save document | Works | `file.save` command |
| `qa-undo-btn` | Titlebar QA | Quick undo | Works | `edit.undo` command |
| `qa-redo-btn` | Titlebar QA | Quick redo | Works | `edit.redo` command |
| `titlebar-ai-btn` | Titlebar QA | Toggles AI Assistant drawer | Works | `toggleAiDrawer()` |
| `titlebar-settings-btn`| Titlebar QA | Opens settings dialog | Works | `SettingsDialog.open()` |

---

## 2. Hub / Start Page

| Element / Action ID | UI Location | Expected Behavior | Initial Status | Target Implementation |
| :--- | :--- | :--- | :--- | :--- |
| `hub-nav-recent` | Hub Nav | Displays recent documents table | Works | Switches to recent view |
| `hub-open-file-btn` | Hub Nav | Opens file selection dialog | Works | Prompts file picker |
| `hub-nav-templates` | Hub Nav | Displays document template gallery | Broken | Switches to template picker |
| `hub-settings-btn` | Hub Nav | Opens settings modal | Works | Shows settings modal |
| `card-create-docx` | Hub Cards | Creates new Word document | Works | `createDocument('docx')` |
| `card-create-xlsx` | Hub Cards | Creates new Excel spreadsheet | Works | `createDocument('xlsx')` |
| `card-create-pptx` | Hub Cards | Creates new PowerPoint presentation | Broken | `createDocument('pptx')` |
| `card-create-pdf` | Hub Cards | Creates new PDF editor | Works | `createDocument('pdf')` |
| `hub-filter-input` | Hub Filter | Filters recent files by title | Works | Instant table filter |
| `hub-drop-zone` | Hub Main | Drag and drop file to open | Works | Reads file bytes and mounts |

---

## 3. Ribbon Bar — Tab: Home

| Button ID | Category | DOCX Expected | XLSX Expected | PPTX Expected | PDF Expected | Current Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `btn-paste` | Clipboard | Pastes clipboard text/HTML | Pastes cell data | Pastes object/text | Pastes text annotation | Partial |
| `btn-cut` | Clipboard | Cuts selection | Cuts active cell | Cuts selected slide/shape | Cuts selected text run | Partial |
| `btn-copy` | Clipboard | Copies selection | Copies active cell | Copies selected slide/shape | Copies selected text | Partial |
| `font-family-select` | Font | Changes font family | Changes cell font | Changes shape/text font | Changes editing font | Works |
| `font-size-select` | Font | Changes font size | Changes cell font size | Changes shape font size | Changes editing font size | Works |
| `btn-font-grow` | Font | Increases font size by 2pt | Increases cell font size | Increases shape font size | Increases font size | Dead -> Fix |
| `btn-font-shrink` | Font | Decreases font size by 2pt | Decreases cell font size | Decreases shape font size | Decreases font size | Dead -> Fix |
| `btn-clear-format` | Font | Strips formatting | Clears cell format | Clears shape format | Resets run format | Dead -> Fix |
| `btn-bold` | Font | Toggles bold | Toggles cell bold | Toggles bold | Toggles bold | Works |
| `btn-italic` | Font | Toggles italic | Toggles cell italic | Toggles italic | Toggles italic | Works |
| `btn-underline` | Font | Toggles underline | Toggles cell underline | Toggles underline | Adds underline annot | Works |
| `btn-strike` | Font | Toggles strikethrough | Toggles cell strike | Toggles strike | Adds strike annot | Works |
| `btn-subscript` | Font | Applies subscript | Disabled (formula cell) | Applies subscript | Disabled | Dead -> Fix |
| `btn-superscript` | Font | Applies superscript | Disabled (formula cell) | Applies superscript | Disabled | Dead -> Fix |
| `font-color-picker` | Font | Changes text color | Changes cell text color | Changes shape text color | Changes text color | Works |
| `highlight-color-picker` | Font | Highlights text | Changes cell fill color | Changes shape fill | Applies text highlight | Works |
| `btn-align-left` | Paragraph | Aligns left | Aligns cell left | Aligns text left | Aligns paragraph left | Works |
| `btn-align-center` | Paragraph | Aligns center | Aligns cell center | Aligns text center | Aligns paragraph center | Works |
| `btn-align-right` | Paragraph | Aligns right | Aligns cell right | Aligns text right | Aligns paragraph right | Works |
| `btn-align-justify` | Paragraph | Justifies paragraph | Disabled | Justifies text | Aligns justify | Works |
| `btn-line-spacing` | Paragraph | Line height options | Disabled | Line height options | Line pitch options | Dead -> Fix |
| `btn-list-bullet` | Paragraph | Bulleted list | Disabled | Bulleted list | Prepends bullet run | Works |
| `btn-list-num` | Paragraph | Numbered list | Disabled | Numbered list | Prepends number run | Works |
| `btn-indent-less` | Paragraph | Decreases indent | Disabled | Decreases indent | Decreases left indent | Dead -> Fix |
| `btn-indent-more` | Paragraph | Increases indent | Disabled | Increases indent | Increases left indent | Dead -> Fix |
| `style-cards` | Styles | Applies H1/H2/Quote | Disabled | Applies slide layout | Disabled | Works |

---

## 4. Ribbon Bar — Tab: Insert

| Button ID | Category | DOCX Expected | XLSX Expected | PPTX Expected | PDF Expected | Current Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `btn-insert-table` | Illustrations | Inserts 3x3 table | Inserts table range | Inserts table on slide | Disabled w/ tooltip | Dead -> Fix |
| `btn-insert-image` | Illustrations | Inserts image from file | Inserts image floating | Inserts image on slide | Inserts image on page | Dead -> Fix |
| `btn-insert-shape` | Illustrations | Inserts rectangle/circle | Inserts shape | Inserts shape on slide | Inserts shape overlay | Dead -> Fix |
| `btn-insert-link` | Elements | Prompts link URL | Inserts HYPERLINK | Inserts slide/web link | Adds link annotation | Dead -> Fix |
| `btn-insert-comment` | Elements | Adds margin comment | Adds cell note | Adds slide comment | Adds sticky note annot | Dead -> Fix |
| `btn-insert-pagebreak` | Elements | Inserts page break | Inserts print break | Inserts new slide | Inserts blank page | Dead -> Fix |
| `btn-insert-textbox` | Elements | Inserts text box | Inserts floating note | Inserts slide text box | Inserts PDF text box | Added |
| `btn-insert-signature` | Annotations | Disabled w/ tooltip | Disabled w/ tooltip | Disabled w/ tooltip | Signature modal dialog | Added |
| `btn-insert-stamp` | Annotations | Disabled w/ tooltip | Disabled w/ tooltip | Disabled w/ tooltip | Stamp picker dialog | Added |

---

## 5. Ribbon Bar — Tab: Layout

| Button / Control ID | Category | DOCX Expected | XLSX Expected | PPTX Expected | PDF Expected | Current Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `layout-margins-select` | Page Setup | Normal/Narrow/Wide | Print margins | Slide margins | PDF crop margin | Dead -> Fix |
| `layout-orientation-select` | Page Setup | Portrait/Landscape | Print orientation | Widescreen/Standard | Rotate pages 90° | Dead -> Fix |
| `layout-size-select` | Paper | A4 / US Letter | Print paper size | 16:9 / 4:3 slide ratio | A4 / Letter scale | Dead -> Fix |
| `layout-columns-select` | Setup | 1, 2, 3 columns | Disabled | Multi-column text | Disabled w/ tooltip | Added |
| `btn-rotate-page-left` | PDF Ops | Disabled w/ tooltip | Disabled w/ tooltip | Disabled w/ tooltip | Rotates page 90° CCW | Added |
| `btn-rotate-page-right` | PDF Ops | Disabled w/ tooltip | Disabled w/ tooltip | Disabled w/ tooltip | Rotates page 90° CW | Added |
| `btn-delete-page` | PDF Ops | Disabled w/ tooltip | Disabled w/ tooltip | Deletes slide | Deletes active page | Added |
| `btn-duplicate-page` | PDF Ops | Disabled w/ tooltip | Disabled w/ tooltip | Duplicates slide | Duplicates active page | Added |
| `btn-merge-pdf` | PDF Ops | Disabled w/ tooltip | Disabled w/ tooltip | Disabled w/ tooltip | Merges external PDF | Added |

---

## 6. Ribbon Bar — Tab: Review

| Button ID | Category | DOCX Expected | XLSX Expected | PPTX Expected | PDF Expected | Current Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `btn-word-count` | Proofing | Shows word stats dialog | Counts active cells | Counts slide words | Counts PDF text words | Dead -> Fix |
| `btn-spellcheck-toggle` | Proofing | Toggles spellcheck | Toggles spellcheck | Toggles spellcheck | Disabled w/ tooltip | Dead -> Fix |
| `btn-review-comment` | Markup | Inserts comment | Adds cell note | Adds slide note | Adds comment | Dead -> Fix |
| `btn-highlight-yellow` | Markup | Highlights yellow | Highlights cell | Highlights shape text | Highlights text yellow | Added |
| `btn-highlight-green` | Markup | Highlights green | Highlights cell | Highlights shape text | Highlights text green | Added |
| `btn-ink-pen` | Ink | Draws on document | Draws on sheet | Draws on slide | Inks freehand on PDF | Partial |
| `btn-ink-eraser` | Ink | Erases ink stroke | Erases ink | Erases ink | Erases ink stroke | Added |
| `btn-show-annotations` | Markup | Toggles markup | Toggles comments | Toggles notes | Toggles annotations | Added |

---

## 7. Ribbon Bar — Tab: View

| Button ID | Category | All Document Types Expected | Current Status |
| :--- | :--- | :--- | :--- |
| `btn-view-pagelayout` | Document Views | Continuous scroll page layout | Dead -> Fix |
| `btn-view-darkmode` | Document Views | Toggles dark canvas background | Dead -> Fix |
| `btn-zoom-fitw` | Zoom Presets | Scales to fit stage width | Works |
| `btn-zoom-100` | Zoom Presets | Resets scale to 100% | Works |
| `btn-zoom-fitp` | Zoom Presets | Scales to fit single page vertically | Works |
| `btn-view-spread` | Document Views | Toggles two-page spread side by side | Added |
| `btn-view-rulers` | Document Views | Toggles horizontal measurement ruler | Added |

---

## 8. Ribbon Bar — Tab: PDF Tools

| Button ID | Category | Expected Behavior | Current Status |
| :--- | :--- | :--- | :--- |
| `btn-pdf-mode-edit` | PDF In-Place | Enters in-place text edit mode | Works |
| `btn-pdf-mode-highlight`| PDF In-Place | Enters highlight annotation mode | Works |
| `btn-pdf-mode-ink` | PDF In-Place | Enters ink freehand drawing mode | Works |
| `btn-export-pdf` | Export | Exports document via pdf-lib | Works |
| `btn-print-doc` | Export | Triggers native print dialog | Added |
| `btn-doc-properties` | Info | Opens document metadata properties | Added |
| `btn-export-images` | Export | Renders each page to PNG image archive | Added |

---

## 9. Left & Right Drawers, Status Bar & File Menu

| Element ID | Location | Expected Behavior | Current Status |
| :--- | :--- | :--- | :--- |
| `btn-toggle-left-nav` | Statusbar | Toggles left navigation drawer open/closed | Works |
| `btn-close-left-nav` | Left Drawer | Closes left navigation drawer | Works |
| `nav-tab-outline` | Left Drawer | Shows headings tree | Works |
| `nav-tab-pages` | Left Drawer | Shows page / slide thumbnails | Works |
| `nav-tab-search` | Left Drawer | Shows Find & Replace interface | Works |
| `editor-find-next` | Left Drawer | Navigates to next find match | Works |
| `editor-find-prev` | Left Drawer | Navigates to previous find match | Works |
| `find-replace-one-btn` | Left Drawer | Replaces current find match | Works |
| `find-replace-all-btn` | Left Drawer | Replaces all find matches | Works |
| `titlebar-ai-btn` | Titlebar | Opens right AI drawer | Works |
| `btn-close-ai-drawer` | AI Drawer | Closes right AI drawer | Works |
| `ai-chip-pill` | AI Drawer | Runs quick study prompt | Works |
| `ai-submit-prompt-btn` | AI Drawer | Submits prompt to AI router | Works |
| `file-menu-overlay` | File Menu | Full-screen backstage view | Partial |
| `btn-file-menu-back` | File Menu | Returns to document | Works |
| `export-as-docx` | File Menu | Exports document as `.docx` | Dead -> Fix |
| `export-as-pdf` | File Menu | Exports document as `.pdf` | Dead -> Fix |
| `export-as-txt` | File Menu | Exports document as `.txt` | Dead -> Fix |
| `export-as-html` | File Menu | Exports document as `.html` | Dead -> Fix |
| `btn-file-close-doc` | File Menu | Closes active document | Dead -> Fix |
