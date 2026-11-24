# Docly format support

| Format | Open and view | Edit | Native save and round trip |
| --- | --- | --- | --- |
| PDF | File picker, drag and drop, Recent, and PDF.js viewing. Some damaged PDFs can be recovered. | Text overlays, annotations, fillable AcroForms, and placed signatures on supported PDFs. | Unedited native saves copy the original bytes. The generated round-trip test compares the complete file. Editing rewrites the document. An overwrite keeps the previous file as a separate backup. |
| Password-protected PDF | Supported encryption schemes open with the correct password. | Viewing and onscreen changes may be possible in a session. | Save and export are blocked. Docly retains the encrypted source bytes and does not generate a decrypted output. |
| Digitally signed PDF | A warning appears on opening when a signature is detected. Docly does not validate cryptographic trust. | Rewriting a signed PDF invalidates its digital signatures. | An unedited native save copies the original bytes. Rewriting requires confirmation. A drawn signature is a visual mark. |
| DOCX | Native import unavailable. | The word processor can create and edit an in-memory document. | Native DOCX export and round-trip verification are unavailable. |
| XLSX | Native import unavailable. | The spreadsheet editor can create and edit an in-memory sheet with a limited formula set. | Native XLSX save and round-trip verification are unavailable. |
| PPTX | Native import unavailable. | The presentation editor can create and edit in-memory slides. | Native PPTX save and round-trip verification are unavailable. |
| TXT and HTML | Open as text. HTML source is displayed as text. | Basic text handling. | Native Save is dedicated to PDFs. |

Standard AcroForm fields stay interactive unless the export explicitly flattens them. Dynamic XFA, complex text shaping, and damaged fonts have limited coverage. An unedited no-loss round trip applies to the native PDF Save action. PDF export may rewrite the document even without edits.
