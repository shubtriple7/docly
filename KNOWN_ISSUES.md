# Known issues and verification limits

## Document editing and recovery

- New DOCX and XLSX files can be edited and saved from the File menu. Files saved by this version of Docly reopen in the editor while their embedded draft and Office parts match. Other DOCX, XLSX, and PPTX packages open in read-only previews and native Save preserves their original bytes. DOCX saves support text, basic emphasis, and tables. Embedded media and shapes are unsupported. XLSX saves support one worksheet with values and formulas. Office conversion and CSV import are unavailable.
- Encrypted PDFs can be opened when PDF.js supports the encryption scheme. The app blocks saving or exporting an encrypted source. Signed PDF editing shows a warning on open. A save that rewrites a signed PDF requires confirmation because it invalidates signatures. An unedited native Save copies the original bytes.
- Standard AcroForm fields remain interactive by default. Dynamic XFA, uncommon form appearances, complex RTL and vertical text editing, and malformed font encodings still need representative document tests.
- The session journal includes a bounded snapshot for pathless PDFs. Documents beyond that budget require an accessible original. Text edits and unsaved AcroForm values have journal coverage. Recovery of other unsaved objects, network shares, disk-full conditions and concurrent app instances has limited verification.
- Native PDF overwrite keeps a separate previous-version backup in the destination folder. Backups can accumulate over repeated saves.
- Recovery history keeps up to ten local versions within 16 MB. PDF versions require the original bytes to fit the recovery snapshot budget. Historical copies open as new documents.
- PDF comparison shows changes in extracted words on corresponding page numbers. Page layout differences remain visible in the side-by-side previews. Folder search reads files on demand and can recognize English text on scanned pages.
- Batch tools write copies into a selected folder. They preserve existing files at the destination. Lossless compression can leave the file size unchanged. Edited PDF copies may invalidate signatures.
- Older study data keyed by a partial hash of a large PDF remains on disk under its original key. The app does not automatically attach ambiguous records to a newly computed full-document key.
- The spreadsheet evaluator has a limited function and reference syntax. It does not promise Excel compatibility for function sets, formatting, or workbook interchange.

## Local AI and large documents

- Ollama must run on a configured HTTP loopback endpoint. Model availability governs useful live testing. Retrieval indexes the first 40 pages of extracted text and does not automatically OCR scanned pages.
- Citations identify pages. Tight geometry for citation highlighting and model compliance with document-only prompts are not fully verified. The chat uses a heuristic fallback when Ollama is unavailable.
- Large PDF memory use depends on page dimensions, zoom, display scale and GPU. Phase A observed hundreds of MiB of renderer and GPU working set during scrolling. There is no fixed 250 MB guarantee.

## Windows release and distribution

- The build has no publisher signature. A signed release, clean Windows account, older-version upgrade, actual Explorer file associations, portable relocation, and leftover registry or data checks still require verification.
- The loose asset license inventory and exact notice for the separately vendored Tesseract worker remain incomplete. The production dependency audit and the development dependency audit are reported separately.
- Cloud sync remains a design document. The app has no implemented cloud sync.

## Human test pass

- Open from Explorer, use a native file picker and drag a file into the app. Reopen it from Recent and recover it after restarting.
- Save a modified PDF to a Unicode path, then try an existing locked file. Reopen the result in another PDF viewer and verify form fields, saved text, and signed-PDF confirmation.
- Use keyboard and a screen reader across dialogs at 125–200% scaling. Move the editor between monitors with different DPI and scroll a large scanned PDF.
- Install and uninstall the signed release on a clean Windows account. Check file associations and try portable relocation.
