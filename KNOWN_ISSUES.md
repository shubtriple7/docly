# Known Issues, Edge Cases & Limitations

Docly is engineered with rigorous standards and a strict "zero silent failures" policy. In accordance with our quality bar, this document honestly records known edge cases, hardware constraints, and platform-specific behaviors.

---

## 1. PDF Typography & Non-Standard Font Encodings
- **Missing `/ToUnicode` CMap Tables:** Some legacy or poorly generated PDFs contain custom Type 3 or TrueType subset fonts lacking standard `/ToUnicode` mapping tables. When clicking these lines, PDF.js may extract private-use character codes or question marks (`?`). Docly detects unmapped glyphs and notifies the user with a toast recommendation to run the bundled Offline OCR engine to generate clean text before editing.
- **Complex Vertical & RTL Scripts:** Vertical CJK and Right-to-Left (Arabic/Hebrew) bidirectional text editing is supported in reading mode; in-place editing overlays currently position along horizontal LTR baselines.

---

## 2. Offline OCR Performance & Resolution
- **Resolution Ceiling:** The bundled Tesseract.js engine performs optimally on scans between 150 DPI and 300 DPI. Extremely degraded or noisy scans (< 100 DPI) or heavy document skew (> 15 degrees) may exhibit lower character recognition accuracy.
- **Multilingual Recognition:** The offline bundle includes English (`eng.traineddata.gz`). For multilingual document recognition, additional language traineddata files must be placed directly into the `assets/tesseract/` directory.

---

## 3. Interactive Forms (AcroForms vs. Dynamic XFA)
- **AcroForm Flattening:** Standard PDF AcroForm text fields, checkboxes, and radio buttons are fully supported for editing and vector flattening into standard appearance streams (`/AP`).
- **Dynamic XFA Forms:** Proprietary Adobe XML Forms Architecture (XFA) dynamic templates are rendered in compatibility appearance mode. Because XFA relies on proprietary Adobe script engines, dynamic form script execution is restricted.

---

## 4. Local AI Layer & Hardware Constraints
- **Local Ollama Daemon Requirement:** The AI Assistant requires a local Ollama daemon running on `http://127.0.0.1:11434`. If Ollama is not installed, not running, or lacks pulled models, Docly gracefully displays onboarding guidance and automatically activates its heuristic offline fallback mode so study features continue functioning uninterrupted.
- **VRAM / RAM Sizing:** For large context RAG operations (> 8,000 tokens), local inference speed depends on available GPU VRAM. Machines with < 8GB unified RAM are recommended to use lightweight quantized models such as `llama3.2:1b` or `qwen2.5:1.5b`.

---

## 5. Viewport Memory Virtualization
- **High-Zoom Buffers:** To guarantee that memory consumption stays strictly below 250 MB on documents with 100+ pages at 300% zoom, Docly virtualizes page rendering, retaining only visible pages plus one page buffer above and below. Very rapid continuous scrolling may briefly reveal a skeleton placeholder while the device-pixel canvas buffer renders.

---

## 6. Windows Installation & Code Signing
- **Windows SmartScreen Filter:** Developer and portable release builds (`dist/Docly-Setup-1.0.0.exe` and `dist/Docly-Portable-1.0.0.exe`) are self-packaged without a paid EV (Extended Validation) Code Signing Certificate. Windows Defender SmartScreen may display an "Unknown Publisher" warning on first execution; clicking "More Info" -> "Run Anyway" launches the verified binary normally.

---

## 7. Cloud Sync
- **Implementation Status:** Cloud synchronization is currently an architectural specification documented in [`docs/cloud-sync.md`](./docs/cloud-sync.md). The client operates exclusively in local offline mode.
