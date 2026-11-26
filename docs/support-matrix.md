# Docly format support

| Format | Open and view | Edit | Native save and round trip |
| --- | --- | --- | --- |
| PDF | File picker, drag and drop, Recent, and PDF.js viewing. Some damaged PDFs can be recovered. | Text overlays, annotations, fillable AcroForms, and placed signatures on supported PDFs. | Unedited native saves copy the original bytes. The generated round-trip test compares the complete file. Editing rewrites the document. An overwrite keeps the previous file as a separate backup. |
| Password-protected PDF | Supported encryption schemes open with the correct password. | Viewing and onscreen changes may be possible in a session. | Save and export are blocked. Docly retains the encrypted source bytes and does not generate a decrypted output. |
| Digitally signed PDF | A warning appears on opening when a signature is detected. Docly does not validate cryptographic trust. | Rewriting a signed PDF invalidates its digital signatures. | An unedited native save copies the original bytes. Rewriting requires confirmation. A drawn signature is a visual mark. |
| DOCX | Read-only text preview of the main document body. | Use File → New Document to edit a new draft. | Native Save writes a DOCX with text, basic emphasis, and tables. Imported files are copied byte for byte. DOCX saves with embedded media or shapes are unavailable. |
| XLSX | Read-only sheet names and a limited cell preview for standard single-sheet workbooks. | Use File → New Spreadsheet to edit a new draft. | Native Save writes a single worksheet with values and formulas. Imported workbooks are copied byte for byte. |
| PPTX | Read-only slide count. | The separate presentation editor can create and edit in-memory slides. | Native Save preserves the presentation bytes. Slide rendering and editing imported presentations are unavailable. |
| TXT and HTML | Open as text. HTML source is displayed as text. | Basic text handling. | Native Save is unavailable for TXT and HTML. |

Standard AcroForm fields stay interactive unless the export explicitly flattens them. Dynamic XFA, complex text shaping, and damaged fonts have limited coverage. An unedited no-loss round trip applies to the native PDF Save action. PDF export may rewrite the document even without edits.

Native Office tests open generated compressed OPC packages through the Electron picker, verify format-specific preview output, save via Electron IPC, compare every byte, reopen the saved copy, and restore it through the session journal. Preview support is limited to standard OOXML paths, ZIP storage or deflate, UTF-8 XML, and bounded XML parts. A separate integration run created files in Microsoft Word, Excel, and PowerPoint, copied them through Docly, then reopened the copies in those applications. It verified document text, a worksheet formula and its result, and a slide title. This covers unchanged copies and does not certify layout rendering or imported Office editing.
