# Known Issues and Limitations

## Offline OCR
- Tesseract.js is bundled with English language data (`eng.traineddata.gz`). For multilingual scans, additional traineddata files must be placed in `assets/tesseract/`.
- Extremely blurry or noisy scans (< 100 DPI) may yield reduced recognition accuracy.

## PDF Encryption
- Standard Security Handler encryption (PDF 1.4-1.7, 40-bit and 128-bit RC4) is fully supported for true decryption and unencrypted export.
- Rare 256-bit AES encryption with proprietary security handlers requires standard Adobe Acrobat extensions.

## Forms & Flattening
- Dynamic XFA forms are rendered in compatibility mode; filled AcroForm fields are flattened to standard PDF appearance streams.

## Large Document Memory
- Virtualization renders visible pages plus 1 buffer page above and below. On 100+ page documents at 300% zoom, non-visible page canvas buffers are recycled to stay well below the 64 MP / 250 MB ceiling.
