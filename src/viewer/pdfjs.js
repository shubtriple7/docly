import * as pdfjs from '../../node_modules/pdfjs-dist/build/pdf.min.mjs';

const distribution = new URL('../../node_modules/pdfjs-dist/', import.meta.url);
pdfjs.GlobalWorkerOptions.workerSrc = new URL('build/pdf.worker.min.mjs', distribution).href;

window.pdfjsLib = {
  ...pdfjs,
  getDocument(source) {
    const input = typeof source === 'string' || source instanceof URL ? { url: source } :
      ArrayBuffer.isView(source) || source instanceof ArrayBuffer ? { data: source } : source;
    return pdfjs.getDocument({
      cMapUrl: new URL('cmaps/', distribution).href,
      standardFontDataUrl: new URL('standard_fonts/', distribution).href,
      iccUrl: new URL('iccs/', distribution).href,
      wasmUrl: new URL('wasm/', distribution).href,
      ...input,
      fontExtraProperties: true,
      isEvalSupported: false,
      enableScripting: false,
      useWorkerFetch: false
    });
  }
};
