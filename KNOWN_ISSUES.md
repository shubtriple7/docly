# Known Issues and Limitations

## Offline OCR
- Tesseract.js is bundled with English language data (`eng.traineddata.gz`). For multilingual scans, additional traineddata files must be placed in `assets/tesseract/`.
- Extremely blurry or noisy scans (< 100 DPI) may yield reduced recognition accuracy.

## PDF Encryption
- Standard Security Handler encryption (PDF 1.4-1.7, 40-bit and 128-bit RC4) is fully supported for true decryption and unencrypted export.
- Rare 256-bit AES encryption with proprietary security handlers requires standard Adobe Acrobat extensions.

## Forms & Flattening
- Dynamic XFA forms are rendered in compatibility mode; filled AcroForm fields are flattened to standard PDF appearance streams.

## Student Study Mode & AI Quizzes
- Ollama local inference requires the Ollama daemon running on `http://127.0.0.1:11434`; if Ollama is unreachable or uninstalled, Docly automatically engages its offline heuristic generation fallback so students can continue studying without disruption.
- Past-paper question extraction recognizes standard exam numbering conventions (e.g. `Q1.`, `Question 2(a)`, `1.`, `[5 Marks]`, `[10M]`); free-form unstructured exam notes are grouped into paragraph clusters using TF-IDF cosine similarity.

## Large Document Memory
- Virtualization renders visible pages plus 1 buffer page above and below. On 100+ page documents at 300% zoom, non-visible page canvas buffers are recycled to stay well below the 64 MP / 250 MB ceiling.
