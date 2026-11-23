# 🎓 ExamReader — Adobe Acrobat-Grade Live PDF Editor for Students

A student-first, production-ready PDF viewer and live in-place editor modeled directly on **Adobe Acrobat Pro** online editor, featuring **intelligent canvas color sampling**, dark/light mode auto-masking, exam revision study tools, freehand ink drawing, and vector PDF exporting.

---

## 🌟 Adobe Acrobat Online Reference Implementation

ExamReader faithfully reproduces the exact Adobe Acrobat online editor interface:
- **Top Dark Charcoal Navigation Bar (`#2c2c2c`)**:
  - Red ExamReader brand icon + title
  - Mode tabs: `Tools` | `Read` | `Edit` (active tab with blue underline) | `Markup` | `Export`
  - Document filename in center with checkmark
  - Quick Search (`Ctrl+F`), Settings, **Download** (vector export), **Ask AI** pill button, compact page counter (`1 / 17`)
- **Left Edit Panel (`#38383b`)**:
  - Header with `Edit` title, Settings gear, and `✕` close button
  - `ADD CONTENT`:
    - `📝 Text` (in-place text box)
    - `🖼️ Image` (insert diagram or formula image)
  - `OTHER OPTIONS`:
    - `Organize pages`
    - `Combine files`
    - `Crop pages`
  - `EXAM HIGHLIGHTER`:
    - 🟡 **Yellow**: Core Concepts & Definitions
    - 🟢 **Green**: 5-Marks / 10-Marks Answers
    - 🔴 **Red**: Common Exam Traps & Warnings
    - 🔵 **Blue**: Formulas, Standards, & RFCs
  - `INK PEN`:
    - 🔴 Red, 🔵 Blue, 🟢 Green, ⚫ Black ink for handwriting notes, drawing arrows, and circling diagrams
- **Vertical Tool Strip (Docked to document, `#38383b`)**:
  - `Select` / Cursor tool
  - `Hand` / Pan tool
  - `Edit Text` (click any sentence or table cell to edit inline)
  - `Highlight Text` (drag over text)
  - `Draw / Pen` (freehand ink canvas)
  - `Sticky Note` (revision callout card)
  - `Whiteout / Erase` (clean mask matching page background)
  - `Zoom In / Out` + Zoom dropdown (`Fit Width`, `Fit Page`, `100%`)
  - `Rotate Clockwise (90°)`
  - `Undo (Ctrl+Z)` / `Redo (Ctrl+Y)`
- **Main Viewport (`#e8e8e8`)**:
  - High-DPI canvas rendering (`window.devicePixelRatio`)
  - Smooth continuous vertical scroll with auto page tracking
  - Centered crisp pages with Adobe drop shadow
- **Right-Side Mini-Thumbnails & Quick Tools**:
  - Clickable numbered page indicator strip (`1`, `2`, `3`...)
  - Right tools: Add Comment, Draw, Stamp, Signature

---

## 🔬 How the Live Editing Mechanics Work

### 1. Intelligent Canvas Color Sampling (The Dark Mode Fix)
When editing dark-mode PDFs, slides, or colored question tables (like the *Computer Networks 5 Marks* question bank):
- `ColorSampler.sampleBackground(canvas, x, y, width, height)` inspects the actual rendered page `<canvas>` and samples 8 perimeter points around the text line.
- If the document is dark navy/black (e.g. `#0b111e`), the mask is set to that exact dark navy color!
- `ColorSampler.sampleTextColor(canvas, x, y, width, height, bgColor)` scans the pixel glyphs inside the bounding box and extracts the exact text color (white, gold, cyan, etc.).
- The in-place editor uses the exact sampled background and font colors. **Zero ugly white boxes on dark pages!**

### 2. Adobe Acrobat In-Place Bounding Box
- When hovering over text in `edit-text` mode, a subtle blue outline appears.
- Clicking any line replaces it with an auto-resizing text editor with 4 white+blue Adobe corner anchor handles (`.adobe-handle`).
- Floating formatting bar appears above:
  - Font Family (Helvetica/Arial, Times New Roman, Courier)
  - Font Size stepper (`-`, `+`)
  - Bold (`Ctrl+B`) & Italic (`Ctrl+I`)
  - Color Picker & Auto-Mask toggle
  - Delete / Erase, Reset to Original, and Commit (`Enter`)

### 3. Auto-Save & Exam Persistence
- All edits, highlights, ink drawings, and revision notes are automatically saved to `localStorage` under `examreader_${fileName}`.
- Refreshing the browser or reopening the file restores all your study annotations instantly!

### 4. Vector PDF Re-Exporting (`pdf-lib`)
- Clicking **Download** (or `Ctrl+S`) uses `pdf-lib` to re-embed all modifications, color-matched masks, highlights, sticky notes, and ink strokes directly into a clean vector PDF (`[filename]-ExamReader.pdf`).

---

## 🚀 How to Run

### Option 1: Quick Windows Launcher
Double-click [`launch.bat`](file:///d:/Dripradar/pdf-reader/launch.bat).

### Option 2: Command Line
```powershell
cd d:\Dripradar\pdf-reader
node server.js
```
Then open **`http://localhost:3000`** in Chrome or Edge.

*(On startup, ExamReader automatically loads the **Computer Networks 5-Marks Exam Revision Sheet** containing Unit 4 Transport Layer, TCP vs UDP comparison table, TCP header format, and TCP flags table).*
