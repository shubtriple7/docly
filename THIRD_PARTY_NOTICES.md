# Third-party notices

Docly's MIT license applies to its own source. The components below retain their upstream licenses.

| Component | Upstream | License |
| --- | --- | --- |
| PDF.js | [mozilla/pdf.js](https://github.com/mozilla/pdf.js) | [Apache 2.0](licenses/pdfjs.txt) |
| pdf-lib 1.17.1 | [Hopding/pdf-lib](https://github.com/Hopding/pdf-lib) | [MIT](licenses/pdf-lib.txt) |
| @pdf-lib/fontkit 1.1.1 | [Hopding/fontkit](https://github.com/Hopding/fontkit) | [MIT](licenses/pdf-lib-fontkit.txt) |
| Tesseract.js worker 7.0.0 | [naptha/tesseract.js](https://github.com/naptha/tesseract.js) | [Apache 2.0](licenses/tesseract-js.txt) |
| Tesseract.js core 7.0.0 | [naptha/tesseract.js-core](https://github.com/naptha/tesseract.js-core) | [Apache 2.0](licenses/tesseract-js-core.txt) |
| English OCR model | [tesseract-ocr/tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast) | [Apache 2.0](licenses/tesseract-js-core.txt) |
| Arimo, Caladea, Carlito, Cousine and Tinos | [Arimo](https://github.com/googlefonts/arimo), [Caladea](https://github.com/huertatipografica/Caladea), [Carlito](https://github.com/googlefonts/carlito), [Cousine](https://github.com/googlefonts/cousine), [Tinos](https://github.com/googlefonts/tinos) | SIL OFL 1.1. See [font notices](licenses/). |
| Inter UI font | [rsms/inter](https://github.com/rsms/inter) | [SIL OFL 1.1](licenses/font-inter.txt) |

The vendored pdf-lib, fontkit, Tesseract.js worker, and Tesseract.js core files match their npm distribution files byte for byte. The decompressed English OCR model matches the upstream tessdata_fast file. The bundled TTF files identify their projects and SIL OFL licensing in the font metadata. Electron and other npm dependencies carry their own notices in their distributions.
