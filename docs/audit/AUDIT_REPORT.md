# Docly independent audit

Audit date 2026-11-24. Reviewed commit `f10ed429bee6d68b6d87ce2a160b6b9d5f2a5697` on Windows 10 build 19045 x64. **Phase A report closed on 2026-11-25 with the verification limits below.** This report distinguishes observed failures, source-verified defects, and unverified behavior. Tests and builds ran from a fresh sibling clone, except for the first dependency-install attempt described below. The source checkout was used for inspection and read-only Node probes.

## Executive summary

1. **SEC-01.** The production renderer can read and overwrite user-accessible files through an unrestricted preload bridge.
2. **SEC-02.** The vendored PDF.js version is affected by CVE-2024-4367 and the document-loading calls omit the recommended mitigation.
3. **SEC-03.** AI response text and user prompts reach HTML sinks without escaping.
4. **DATA-01.** Save tells users their document was saved without persisting it.
5. **DATA-02, DATA-03.** Office imports fail to load document content and Word export produces an invalid DOCX file.
6. **DATA-06, DATA-07.** PDF export removes interactive forms by default and invalidates digital signatures without warning.
7. **SEC-04, SEC-05.** The dev server uses permissive CORS and a textual path boundary. Main-process embedding cache paths are also insufficiently constrained.
8. **AI-02.** Opening two PDFs in succession indexed the second document under the first document’s key.
9. **REL-04.** The Windows release archive omits the runtime fonts and OCR assets.
10. **QA-01, QA-02.** The default test command covers only one machine-dependent suite. The contract checks missed eight of fifteen mutations.

## Findings by severity

| ID | Severity | File and line | Defect and verification | Suggested fix |
| --- | --- | --- | --- | --- |
| SEC-01 | Critical | `preload.js:7–8`, `main.js:273–288` | Source-verified. The bridge forwards renderer-supplied absolute paths and bytes directly to synchronous filesystem calls. No sender authorization, path grant, or input size limit. | Bind document grants to a trusted sender and explicit native open/save selection. Persist recent grants in the main process and bound file sizes. |
| SEC-02 | High | `vendor/pdf.worker.js:22`, `index.html:1049`, `src/viewer/pdf-viewer.js:339,485,513`, `src/study/past-paper-analyzer.js:62` | The shipped worker identifies 3.11.174. All four calls omit `isEvalSupported: false`. The upstream affected range includes 3.11.174. A crafted-file test was not run. [Mozilla advisory](https://github.com/mozilla/pdf.js/security/advisories/GHSA-wgrm-67xf-hhpq) | Upgrade both vendored artifacts together to a supported patched release and disable evaluation where applicable. |
| SEC-03 | High | `src/index.js:1257,1284`, `src/ai/ai-router.js:393,552,556` | Source-verified. Raw prompt interpolation reaches `innerHTML`. Citation formatting replaces numeric citation markers but otherwise returns input unchanged to HTML sinks. No active payload was run. | Construct text nodes and citation anchors separately. Validate citation IDs against retrieved pages. |
| SEC-04 | High | `server.js:27–55,67` | An isolated launch showed `Get-NetTCPConnection` listening on `::` at port 3000. Source inspection confirms no hostname in `listen`, wildcard CORS, entire checkout as static root, textual-prefix containment, and uncaught URL decoding. An active traversal test was not run. | Bind loopback explicitly, serve an allowlist of public assets, use canonical containment, reject malformed paths and drop unnecessary CORS. |
| DATA-01 | High | `src/index.js:196–206,1141–1142,1344–1345` | Source-verified end-to-end wiring. The active Save command only issues a success toast. The byte-writing bridge is called from legacy `app.js:987–989`, which `index.html:1048–1055` does not load. Disabling Save left the contract tests green. | Persist through format-specific serializers and show success after write completion. Suppress Save for formats with unsupported persistence. |
| DATA-02 | High | `src/index.js:208–216` | An isolated Electron renderer intercepted `downloadBlob` and printed the complete DOCX payload, `Docly Document Content`. The command wraps content in a Blob with an OOXML MIME label and never builds a ZIP package. | Serialize valid DOCX or disable this export. Test ZIP parts and external re-open. |
| DATA-03 | High | `src/index.js:1537–1581` | Source-verified. Spreadsheet and presentation branches report success without importing file bytes. Word falls through UTF-8 decode of the ZIP bytes. The contract suite creates in-memory files and does not exercise Office import or round trips. | Implement OOXML parsing with preservation guarantees or gate these file types and state limitations in the picker. |
| SEC-05 | High | `main.js:361–385` | Source-verified. Unrestricted string interpolation into the embeddings cache path permits directory components. The write directly replaces the computed file. | Accept only a fixed hash format and verify resolved containment. Cap cache entry size and use atomic replacement. |
| SEC-06 | High | `main.js:32–40`, `index.html:1–10`, `src/ai/ollama-client.js:8–17,60–87` | Production disables sandbox while exposing a privileged preload bridge. No document CSP was found in source or the isolated renderer probe. Ollama accepts arbitrary base URLs. One default startup trace observed only app and loopback origins, which does not establish an enforced policy. | Enable sandbox, add restrictive CSP and navigation/permission policy, enforce exact loopback origins in code and reject remote endpoints and redirects. |
| DATA-06 | High | `src/exporter/pdf-exporter.js:169–215` | A no-edit AcroForm export lost its named field. The independent PyMuPDF render matched the original but both no-edit and edited exports reported a missing widget reference. | Preserve interactive fields by default and require an explicit flatten option. Validate field trees and widget references in exported bytes. |
| AI-02 | High | `src/index.js:1552–1566` | The delayed indexer reads the mutable shared viewer during each iteration and associates results with the captured tab fingerprint. An isolated test opened Alpha.pdf and Beta.pdf in quick succession. The indexing callback received Beta document only under both document keys. Live model responses were outside the probe. The same path caps indexing at 40 pages. | Index an immutable PDF handle, bind the job to document identity and cancel on switch/close. State the indexing scope. |
| DATA-07 | High | `src/index.js:220–226`, `src/exporter/pdf-exporter.js:37–55,289–302` | External signature validation found that the exported copy retained a now-invalid signature, without a UI warning. | Detect signed input before serialization, explain signature invalidation and require confirmation before export. |
| REL-04 | High | `package.json:30–34`, `src/pdf-editor/ocr-engine.js:103–105`, `src/exporter/pdf-exporter.js:197–201` | The production archive excludes the entire assets tree. ASAR extraction confirmed the bundled font and OCR data are missing. | Set explicit package inclusions for runtime assets and assert their exact shipped paths in the packaging test. |
| DATA-04 | Medium | `main.js:273–275,328–332,456–474,507–512` | Source-verified direct writes for byte saves can truncate the destination before completion. Study writes rename before copying the backup, so the backup is another copy of the newly written data. Settings and session use temp/rename but fixed temp names. Crash, disk-full, and concurrent-instance behavior unverified. | Use unique same-directory temp files, flush and replace, preserve the preceding valid generation and serialize concurrent writers. |
| DATA-05 | Medium | `src/index.js:1414–1442,1585–1611`, `preload.js:1–25` | Renderer relies on obsolete `File.path` and does not expose `webUtils.getPathForFile`. Synthetic File probe opened with `filePath=null`. Native drag unverified. Failed recent reads can substitute a generated sample or open an empty editor. | Resolve native path via a restricted preload API, register an authorized grant, and show an error for a missing recent file. |
| DATA-08 | Medium | `src/index.js:1542–1550`, `src/viewer/pdf-viewer.js:323–341`, `src/exporter/pdf-exporter.js:48–55` | Two real encrypted PDFs opened but could not be exported. The viewer gets a password while the exporter uses retained encrypted bytes. | Preserve a verified export representation for supported encryption or block the export action with an accurate limitation. Make any encryption removal explicit. |
| PERF-01 | Medium | `src/viewer/pdf-viewer.js:112–174,717–735`, `KNOWN_ISSUES.md:31–32` | The measured 200- and 1,000-page scroll workloads retained dozens of canvases and exceeded the documented memory guarantee. | Evict offscreen canvases and measure memory against a repeatable scroll workload before stating a cap. |
| DATA-09 | Medium | `src/core/study-store.js:13–44` | Distinct equal-length inputs with identical prefixes had the same study fingerprint in a Node probe. | Hash the full document and migrate old identities without merging conflicting study records. |
| DATA-10 | Medium | `src/core/session-manager.js:131–162,246–279`, `src/index.js:1445–1476` | Source inspection shows that PDF recovery does not restore pathless base bytes or reload the viewer, even though it reports successful tab recovery. | Restore via the normal document-open entry point and persist pathless snapshots or show a concrete recovery failure. |
| AI-01 | Medium | `src/ai/ollama-client.js:72–117,152–197,234–260` | Mocked fetch with a single valid JSON line split at byte 15 yielded `split chat result ""`. Chat, generation and model pull parse each chunk as standalone lines. The constructor timeout is not used for chat and generation. | Buffer incomplete lines, flush the decoder, handle malformed records explicitly and apply request timeouts with abort cleanup. |
| SEC-07 | Medium | `main.js:390–408` | Source-verified renderer-triggered spawn with fixed arguments, preconfigured user-specific path and relative candidates, and no singleton or rate limit. Successful launch without Ollama installed was not observed. | Resolve a trusted absolute installation path. Permit one in-flight startup and confirm the child reached readiness. |
| CALC-01 | Medium | `src/ui/spreadsheet-grid.js:221–306` | Independent 50-case expected-value probe passed 31. `=A2^3` returned 33 instead of 27, `=$A$3+1` returned 4 instead of 8, and summing a cell containing `12 apples` returned 12 instead of 0. | Parse tokens without stripping unsupported operators, support absolute refs and return spreadsheet errors explicitly. |
| QA-01 | Medium | `package.json:12–20`, `tests/run-all-tests.js:30,148–165`, `tests/visual-regression.js:28–41` | Default test points to one suite, depends on port 3000 and a personal Downloads PDF. Measured inconsistent screenshots and exit status. Missing baselines are recorded and accepted in the same run. The performance case computes an elapsed value without asserting latency. | Make a hermetic suite entry point, check in generated fixtures and approved baselines, isolate profiles and assert first meaningful render timing. |
| QA-02 | Medium | `tests/contract-tests.js:48–70,80–173,225–249,313–333`, `tests/phase3.5-hardening-tests.js:519–546` | Registry shape checks count callable handlers, and a bare element ID qualifies as a bound UI action. Contract performs two programmatic menu clicks with a DOM effect and invokes office editor methods directly. Independent enumeration found 94 commands and 130 hub buttons, 131 after creating a DOCX tab. | Enumerate actual controls and native menu entries separately. Use real input and assert a visible and persistent effect for each supported action. |
| QA-03 | Medium | `tests/hidpi-tests.js:229–231,552–560`, `tests/open-and-drag-drop-tests.js:67,100–108,308–329` | HiDPI threshold is 0.88 and a missing screen canvas yields hardcoded pass with `0.98`. The open suite passed 9/9 using synthetic input and a recent-file case that explicitly expects the sample. | Compare two known-good render targets and fail when either is missing. Assert recent-file byte identity and exercise native Electron file paths. |
| QA-04 | Medium | `eslint.config.js:1`, `package.json:23` | `npm run lint` exited 1 with 79 errors and 40 warnings. Node and DOM globals account for many findings. Root main/preload/server files are outside the lint command. | Configure browser/Node per file group, lint production entry points, fix warnings and fail CI on regressions. |
| REL-01 | Medium | `package.json:45–102`, `tests/phase5-tests.js:418–466` | Builder reported signing skipped. Windows reports the 150,912,915-byte Setup executable as `NotSigned`. The Phase 5 packaging pass checks configuration and artifacts, without signing or clean-profile lifecycle verification. | Sign both targets and test install, upgrade, associations and uninstall on a disposable Windows VM. |
| REL-03 | Medium | `assets/tesseract/worker.min.js:1`, `package.json:30–34` | The separately vendored Tesseract worker refers to a missing sidecar. The ASAR contains a sidecar for the distinct dependency build but no associated vendored files. | Recover the exact upstream component notices and include them in the distributable. |
| REL-02 | Low | `package-lock.json` and `package.json:112–126` | `npm audit` exited 1 with 6 moderate advisories in the builder dependency chain, rooted in minimatch. The suggested force fix changes electron-builder to 24.13.3. | Evaluate a compatible builder update or a narrow dependency override and retest both targets. |

## Electron preload review

`preload.js:5–25` exposes 19 request channels and two subscriptions. Main has one production BrowserWindow. It explicitly disables Node integration and sandbox, enables context isolation, and leaves webSecurity, insecure-content, remote module and webview options unspecified. The main code has no explicit window-open or navigation policy. The audited test windows commonly enable Node integration and disable context isolation, so passing renderer tests provide limited production-boundary evidence.

| Channel | Main handler and boundary |
| --- | --- |
| dialog:open-document | L223. Native picker controls selection. Accepts all file types via wildcard and reads selected bytes synchronously without a size cap. |
| dialog:save-document | L249. Returns native-selected path, but path selection does not authorize or constrain subsequent writes. Renderer controls the default name. |
| file:save-bytes / file:read-bytes | L273 / L282. Arbitrary supplied path. See SEC-01 and DATA-04. |
| store:get-study-data / store:save-study-data | L302 / L323. Fixed paths. Parsed and caller-provided datasets have no validated schema or size limit. |
| system:notify / system:get-userdata-path | L340 / L356. Caller-supplied notification strings and local path disclosure. No rate limit in the handler. |
| store:get-embeddings / store:save-embeddings | L361 / L374. Unconstrained path key, with cache write accepting arbitrary JSON. |
| ollama:start-service | L390. Fixed command arguments and limited candidate list. No sender, readiness or concurrency check. |
| session:save / session:get / session:clear | L456 / L468 / L480. Fixed files but unrestricted write, read and delete operations for a bridge caller. |
| store:get-settings / store:save-settings | L497 / L507. Fixed settings path, unchecked schema and size. |
| log:crash / log:get-crashes | L438 / L443. Fixed log path. Configurable text fields, unbounded append and full-file read. |
| system:get-app-info | L520. Reads version, platform and runtime metadata, with no caller input. |
| app:open-file / app:trigger-action | `preload.js:24–25`. Event data forwarded to callbacks. The Electron event object itself stays in preload. No unsubscribe exposed. |

`main.js:245–246` also registers an unbridged legacy PDF alias that relies on an undocumented `ipcMain.handlers` lookup. Startup association parsing at `main.js:9–16` checks only `argv[1]`, existence and extension. An installed association launch and subsequent instance handoff were not verified. No main-process `shell.openExternal` or renderer-controlled command argument path was found in the inspected code.

## Test quality and observed runs

| Command or suite | Result and limit |
| --- | --- |
| `git clone --local` to system temp | Failed with `Improper link` across drives. The first command inadvertently continued with `npm ci` in the source checkout and refreshed its ignored dependencies. `git status --short` remained clean. |
| Fresh `git clone --no-hardlinks` and `npm ci` | Succeeded. 383 packages installed, 384 audited. Deprecation warnings for inflight, rimraf, glob and boolean. |
| Runtime/version probes | Shell Node 24.16.0 and npm 11.4.1. Actual Electron 45.4.1 includes Chromium 156.0.8078.100 and Node 24.22.3. Vendored PDF.js 3.11.174. Installed pdf-lib 1.17.1, @pdf-lib/fontkit 1.1.1, tesseract.js 7.0.0. |
| `npm audit` | Exit 1. Six moderate entries in the minimatch/build dependency chain. Vendored scripts are outside npm audit coverage. |
| `npm run lint` | Exit 1. 119 findings (79 errors, 40 warnings). |
| `npm start` | Initial 12-second probe timed out while downloading Electron. After Electron installation, the retry exited 0. No interactive startup behavior was measured in that retry. |
| `npm test`, three initial runs | 12/14 each, exit 1 each. Hub/workspace visual diffs were 73.94%/42.99%, then 99.33%/98.93% twice. These overlapped other Electron runs and could share a profile. |
| `npm test`, three additional runs | 12/14, 14/14, 14/14. Machine-specific Downloads fixture exists here. A clean clone did not create it. |
| `npm run test:phase1` | 7/7 after lifting the 12-second initial cap. Predominantly direct editor state and visual checks. |
| `npm run test:phase2` | 5/5 after lifting the initial cap. Form flatten assertion can fail, but tests rely on programmatic form interaction and fixture OCR behavior. |
| `npm run test:phase2.5` | 7/7 after lifting the initial cap. Registry shape and mocked models, explicit wrong-password check, and a decryption pass logged with `exportedSize=0B`. |
| `npm run test:phase3` | 5/5. Observable study features, but scripted state changes and screenshots written to a personal Antigravity path. |
| `npm run test:phase3.5` | 7/7. Functional checks coexist with tautological registry auditing. |
| `npm run test:phase4` | 8/8. A test interception counted 98 requests and 0 external. It uses string-prefix origin checks at L29–34 and L448–452 and mock provider data. This does not prove production egress restrictions. |
| `npm run test:phase5` | 8/8. Packaging and cloud-architecture assertions inspect configuration/documentation. Install lifecycle remains unverified. |
| `npm run test:hidpi` | 8/8 after the initial timeout. New SSIM 0.945, old CSS-scale control 0.811, gate 0.88. |
| `electron tests/phase1.5-hardening-tests.js` | 8/8 on rerun. Separate from the suite labeled Phase 1.5 in the historical report. |
| `electron tests/contract-tests.js` | 8/8. Only two programmed menu clicks validate visible overlay transitions. Other checks generally operate below the UI. |
| `electron tests/open-and-drag-drop-tests.js` | 9/9. Synthetic events, sample fallback, and no Explorer drag evidence. |
| `npm run dist` | Exit 0. Produced unsigned Setup (150,912,915 bytes), Setup blockmap and unsigned Portable (129,138,479 bytes). |
| Electron renderer probe | 94 commands. Hub 130 controls, 12 with layout rectangles. DOCX editor 131 controls, 46 with rectangles. All counted controls were buttons, with zero explicit ARIA menuitems. Native menus and all state-dependent surfaces were outside the count. File wrapper path was null. Observed origins were the app file origin and `http://127.0.0.1:11434`; this isolated probe lacked main-process IPC handlers. |
| Formula reference probe | 31/50 matched. Independent reference expectations used basic arithmetic and spreadsheet semantics. Eight exponentiation and eight absolute-ref failures plus division-by-zero, text aggregation and unknown function handling. No LibreOffice comparison. |
| Ollama stream probe | Stubbed one valid NDJSON record split across two chunks. Expected `café`, received empty string. |

## Mutation checks

Fifteen independent runtime changes were applied before the contract suite assertions in a disposable clone. The corrected harness loaded the same app via an absolute file URL and allocated a separate Electron profile to each run. The first harness attempt incorrectly resolved the file under `tests/` and those runs were discarded. The unmutated control under the corrected harness passed 8/8.

| Change | Contract result |
| --- | --- |
| Disable Save command | Missed, 8/8 |
| Disable DOCX export command | Missed, 8/8 |
| Disable font enlargement | Missed, 8/8 |
| Disable bold | Missed, 8/8 |
| Disable italic | Missed, 8/8 |
| Disable spreadsheet sort | Missed, 8/8 |
| Disable slide shape insert | Missed, 8/8 |
| Disable slide text-box insert | Missed, 8/8 |
| Disable DOCX table insert | Caught, gate 2 failed |
| Disable DOCX page break | Caught, gate 2 failed |
| Disable word count dialog | Caught, gate 2 failed |
| Make SUM return -1 | Caught, gate 3 failed |
| Disable slide creation | Caught, gate 4 failed |
| Disable PDF sticky-note insertion | Caught, gate 5 failed |
| Suppress backstage File click | Caught, gate 8 failed |

Eight of 15 changes escaped the contract suite. Coverage in other suites for these mutations is unverified. The contract run reported 54 registered UI bindings and 62 controls inspected by its button heuristic. The separate DOM snapshot counted the whole document in the sampled states.

## Large PDF performance spot check

A hidden, isolated Electron renderer generated simple text PDFs and opened them sequentially in the same window. Timing starts after PDF generation and ends when a page-one canvas exists. It includes neither user-perceived paint verification nor a scrolling workload.

| Pages | First canvas | DOM nodes | Canvases | Renderer working set | GPU working set |
| --- | --- | --- | --- | --- | --- |
| 200 | 1,033 ms | 2,298 | 1 | 167,304 KiB | 270,340 KiB |
| 1,000 | 499 ms | 3,909 | 1 | 237,716 KiB | 282,904 KiB |

The 1,000-page file benefited from a warm process and both observations are point samples. The probe reported 19,300,000 bytes of JS heap in both snapshots. Peak working sets, idle CPU, frame times and long-session growth remain unverified.

## Claim reconciliation

- **60/60 and zero failures across all suites.** False as a description of the audited default command. `docs/test-report.md:17–27` claims 51/51 across eight selected suites. The Phase 0 runner alone reports 14 gates. The eight scripted phase suites returned 55/55 combined on rerun. The separate hardening suite adds eight independent gates.
- **89 registered, 100% audited, 0 dead.** 89 is false at this commit. The renderer and phase harness both counted 94. The reported zero is a callable-handler count. It does not show that 94 commands perform their intended effect, or that every UI control is wired.
- **SSIM above 0.98.** Contradicted by the observed 0.945 result. The gate threshold is 0.88 and the old CSS-scale control scored 0.811. The separate hardening suite reported 0.98% export pixel difference, a different metric. The HiDPI suite also has a hardcoded missing-canvas fallback.
- **No known issues.** Contradicted by the findings and by the checked-in `KNOWN_ISSUES.md`, which already describes typography, offline OCR, XFA and resource constraints.
- **Strictly localhost.** Default profile observations cover tested requests only. The configurable endpoint and absent production allowlist preclude a universal guarantee.
- **Office file lifecycle works.** Contradicted by the import branches and the exported DOCX payload.
- **Runtime Chromium 128 and Node 24.16 inside Electron.** Contradicted by the runtime probe.

## Licensing and packaging

The lockfile reports MIT, ISC, Apache-2.0, BSD-2-Clause, BSD-3-Clause, BlueOak-1.0.0, 0BSD, OFL-1.1, Python-2.0, WTFPL and several dual-license expressions. The six `@fontsource` dependencies are listed as OFL-1.1. Separate direct TTF copies for Tinos, Arimo, Cousine, Carlito, Caladea and Inter ship under `assets/fonts`. Their upstream notices and provenance need verification independently of those npm packages. The checked source carries PDF.js Apache license headers, but standalone notices, Tesseract data provenance, icons and full installer notice completeness are unverified. Package metadata and the server banner explicitly use ONLYOFFICE naming. Source or asset copying, icon and brand similarity, and trademark permissions remain unverified.

NSIS config is per-user and portable is a separate target. No auto-update implementation or feed was found in the inspected main/package config. The runtime uses Electron's `userData` path for persistence. Portable storage across different hosts and registry/file leftovers after uninstall remain unverified.

## Prioritized fix plan

1. Close unrestricted filesystem IPC and constrain the embedding cache. Upgrade PDF.js and block untrusted markup, remote requests and navigation from the renderer. Harden the dev server and enable Electron sandboxing.
2. Fix Save truthfulness and atomicity. Disable invalid Office export/import or implement valid round trips and verified save/recovery behavior. Prevent recent-file substitutions.
3. Repair Ollama record framing and tab ownership. Add timeout, cancellation, source isolation and default loopback policy tests.
4. Make the test runner hermetic. Establish audited fixtures, non-fabricated visual baselines and production-equivalent Electron test windows. Add regression coverage for each uncaught mutation.
5. Finish native Windows packaging, notice inventory, accessibility and sustained performance measurements using an isolated profile and clean VM.

## Phase A follow-up, 2026-11-25

| Check | Evidence and limits |
| --- | --- |
| Excel reference | Excel COM recalculated all 50 cases in a new workbook and confirmed the 31 matches and 19 mismatches. Circular behavior was tested separately. Relative-reference relocation remains unverified. |
| External PDF round trip | Reopened a generated one-page AcroForm PDF and both Docly outputs with PyMuPDF and pypdf. The no-edit output kept the same pixels, title and text but removed the named field. The edited export rendered and extracted the intended field text. Both outputs generated missing object errors for reference 9 0 R. |
| AI cross-document indexing | Opened generated Alpha.pdf and Beta.pdf in immediate succession. The indexing callback received Beta document only under both keys. This independently reproduces AI-02 without a real model or private documents. |
| Portable launch | The unsigned executable launched a child from Windows temp and created the explicitly supplied temporary Electron profile. USB relocation and default profile location remain unverified. |
| NSIS lifecycle | Silent install, same-version reinstall and uninstall each exited 0. Installed executable launched with an explicitly supplied profile. Uninstall removed all entries under the temporary install path and left that profile. No matching HKCU uninstall entry remained. Older-version upgrade, file-association ownership, privilege prompts and clean Windows user profile remain unverified. |
| Packaged licenses | Inspected 2,562 entries in app.asar. No root or direct assets/vendor notice files were present. Loose output includes Electron and Chromium notices. Both binaries report NotSigned. The vendored Tesseract worker points to worker.min.js.LICENSE.txt, which was absent. |
| Startup modal semantics | The DOM inventory for dialog elements, dialog roles and aria-modal found only the command palette. Password dialog source contains an autofocus input without dialog semantics. Full assistive technology verification remains open. |

### Additional Phase A measurements

- Native Office fixtures generated with python-docx, Excel, and PowerPoint each held a unique text marker. In the Docly renderer, the Word paragraph marker was absent, spreadsheet cell A1 was null, and the presentation marker was missing from the deck. Save returned handled in all three cases. Office round-trip export was blocked by the Save stub and the invalid DOCX payload described in DATA-01 and DATA-02.
- Chromium accessibility inspection of a 960 × 640 hub reported 12 buttons and zero unnamed buttons. Fifteen consecutive Chromium keyboard Tab inputs visited hub actions, the filter, recent-file controls and Browse Computer. All sampled focus targets had a solid 1.6 px outline and matched focus-visible. The hub remained laid out without document-level horizontal overflow at Electron zoom factors 1, 1.25, 1.5 and 2. This does not establish dialog keyboard coverage, screen reader announcements, or Windows mixed-DPI behavior.

### Locked production npm dependencies

| License | Packages and versions |
| --- | --- |
| OFL-1.1 | @fontsource/arimo, caladea, carlito, cousine, inter and tinos (all 5.3.0) |
| MIT | @pdf-lib/fontkit 1.1.1, @pdf-lib/standard-fonts 1.0.0, @pdf-lib/upng 1.0.1, bmp-js 0.1.0, is-url 1.2.4, node-fetch 2.7.0, opencollective-postinstall 2.0.3, pdf-lib 1.17.1, regenerator-runtime 0.13.11, tr46 0.0.3, whatwg-url 5.0.0, zlibjs 0.3.1 |
| Apache-2.0 | idb-keyval 6.3.0, tesseract.js 7.0.0, tesseract.js-core 7.0.0, wasm-feature-detect 1.10.1 |
| MIT AND Zlib | pako 1.0.11 |
| 0BSD | tslib 1.14.1 |
| BSD-2-Clause | webidl-conversions 3.0.1 |

The production lockfile subset contains 25 dependency entries. It does not establish the provenance of loose fonts, the separate traineddata and WASM, or the four icons. Git history introduced the current branded icon bundle in the Phase 2 commit. Only the four different binary SHA-256 values and absence of ONLYOFFICE-named app.asar entries were verified. These checks cannot establish independent creation or settle brand similarity.

### Signature, encryption and rendering checks

- Generated a signed PDF with a disposable self-signed certificate using pyHanko 0.38.2. With that certificate explicitly trusted for the test, the original signature verified as intact and valid. The exported PDF still listed one signature, but pyHanko found it was no longer intact. The UI only reported that the file loaded and displayed no export warning.
- Generated RC4-128 and AES-256 inputs using pypdf. The active open path accepted the correct password and showed a Loaded toast for each. The active export path failed for both with pdf-lib reporting an encrypted input. Neither run emitted export bytes. This differs from the historical Phase 2.5 gate, which logged success with exportedSize=0B.
- A second large-PDF run used an offscreen-painted Electron window and 300 requestAnimationFrame intervals while requesting page jumps. For 200 pages, p50 was 16.9 ms, p95 85.1 ms, max 109.7 ms, and 44 PDF canvases remained at the sampling point. Sampled peak working set was 399,768 KiB renderer and 513,076 KiB GPU. For 1,000 pages, p50 was 17.0 ms, p95 112.4 ms, max 122.7 ms, and 39 canvases remained. Sampled peak was 776,428 KiB renderer and 522,448 KiB GPU. Peak memory was sampled every 200 ms. The 1,000-page run reused the renderer from the 200-page case. This is a measured scripted workload rather than a user scroll trace.
- Three seconds after scrolling, sampled GPU and renderer CPU were 1.25% and 0.95% for 200 pages, and 1.81% and 2.47% for 1,000 pages. These are point samples. The first hidden-window performance approach stalled without animation frames, so only the offscreen-painted run was used.
- Primary text-to-sheet contrast ratios derived from styles.css were 16.10:1 light, 13.67:1 dark, 11.10:1 sepia, and 18.98:1 high contrast. Primary text-to-ribbon-background ratios were 14.77:1, 12.27:1, 10.46:1, and 19.56:1 respectively. Component states, icons, and muted text are outside this sample.

### Recovery, document identity and errors

- A CDP file-picker test selected a real file named Docly audit résumé 文件.txt. The renderer read the correct contents but its stored filePath was null and the production preload did not expose getPathForFile. This does not simulate a native Explorer drop.
- Corrupt input produced an error toast reading Failed to load PDF: Invalid PDF structure. An actual AES-256 input displayed a password dialog and the wrong password produced Incorrect password. The live dialog had no role attribute and its password field had no explicit accessible label.
- In two 100,000-byte generated buffers that differed at byte 90,000, computeDocumentFingerprint returned the same value, fp_cd5c12878c8fe7f8f13ce8cc07ed9ab7e6492dce895ed94355c67287eb77ae44. The advertised SHA-256 was applied to a prefix and length rather than all bytes.
- Two formula cells with a circular dependency began at 3 and 4, then yielded 5 and 6, then 7 and 8 under repeated recomputation. The existing formula finding includes this order-dependent growth.
- In a separate 20-cycle PDF edit exercise, edit, undo and redo succeeded 20/20 each. After closing each tab, global history grew from 1 to 20 entries, DOM counts grew from 1,897 to 1,922, and reported heap stayed at 13,400,000 bytes. History retains closed-document operations independently from the open-tab list.
- The application session snapshot includes edits and path metadata but omits base PDF bytes, and restore creates a replacement tab without loading its PDF in the viewer. Recovery checks that only assert the number of recreated tabs miss this gap.

### Archive contents and repeatability

- The packaged application archive contains 25 dependency notice paths, including the npm Tesseract worker sidecar. The separately vendored Tesseract worker has a different SHA-256 from that npm worker. Its own sidecar is absent from the repository. The direct assets tree was excluded entirely from the actual build.
- Extraction from app.asar found vendor/pdf.min.js and tests/run-all-tests.js, but found neither assets/fonts/Tinos-Regular.ttf nor assets/tesseract/eng.traineddata.gz. The resources directory contained app.asar and elevate.exe only. The renderer still requests both absent files by those relative paths.
- A fresh loopback test instance used port 30481 because an existing process occupied 3000. The disposable copies of the runners changed only their start URL and each execution received a separate Electron profile. Across three passes, the same eleven suites completed with 86 passing checks each. The HiDPI suite timed out in all three at 45 seconds, after printing its 16-case zoom/DPR result. Each pass therefore lacked the remaining HiDPI verdicts. The earlier successful eight-check HiDPI result is a separate run.

### Native menu and branding checks

- Loaded the actual Electron main entry point in a temporary profile. Its application menu has five top-level menus (File, Edit, View, Docly AI and Help) and 25 non-separator leaf entries. In the same instance, total/laid-out DOM controls were 130/12 in the hub, 131/46 in DOCX, 132/47 in XLSX, 133/51 in PPTX and 140/40 in PDF. The six backstage items are included in each total. Enumeration does not establish effect coverage.
- The current Docly PNG is a four-tile office suite mark. The published ONLYOFFICE symbol uses three offset diamond layers, a different graphic in the inspected reference. The checked project metadata and UI still directly use the ONLYOFFICE name. Another publisher lists a document scanner under the Docly name. These public comparisons are evidence for a name/provenance review, with no determination of rights or copying. [ONLYOFFICE brandbook](https://static-www.onlyoffice.com/static/brandbook%28ENG%29.pdf) [ONLYOFFICE legal notices](https://www.onlyoffice.com/legalterms) [App Store listing](https://apps.apple.com/us/app/docly-document-scanner/id6759534674)
- The audit host's Ollama tags endpoint exposed no models. Live model prompt-following remains unverified. The inspected chat path sends messages and no tool declaration. The application receives model text as a distinct concern covered by SEC-03.
- An isolated HiDPI retry with a 180-second budget completed 8/8. Increasing the budget resolves the short-run timeout on the observed retry. It does not prove the 45-second runs would all have passed.

### Development dependency license inventory

<details>
<summary>Lockfile development dependencies by declared license</summary>

| License | Packages and versions |
| --- | --- |
| (MIT OR CC0-1.0) | type-fest 0.13.1 |
| (WTFPL OR MIT) | utf8-byte-length 1.0.5 |
| 0BSD | tslib 2.9.1, tslib 2.9.1, tslib 2.9.1, tslib 2.9.1, tslib 2.9.1, tslib 2.9.1, tslib 2.9.1, tslib 2.9.1 |
| Apache-2.0 | @eslint/config-array 0.23.6, @eslint/config-helpers 0.7.0, @eslint/core 1.2.1, @eslint/object-schema 3.0.5, @eslint/plugin-kit 0.7.3, @humanfs/core 0.19.2, @humanfs/node 0.16.8, @humanfs/types 0.15.0, @humanwhocodes/module-importer 1.0.1, @humanwhocodes/retry 0.4.3, @malept/cross-spawn-promise 2.0.0, @playwright/test 1.65.1, ejs 3.1.10, eslint-visitor-keys 3.4.3, eslint-visitor-keys 5.0.1, exponential-backoff 3.1.3, filelist 1.0.6, jake 10.9.4, playwright 1.65.1, playwright-core 1.65.1, sumchecker 3.0.1 |
| BlueOak-1.0.0 | @isaacs/nonrecursive-glob-match 1.1.0, chownr 3.0.0, graceful-fs 4.2.12, isexe 3.1.5, isexe 4.0.0, minimatch 10.2.6, minimatch 11.0.9, minipass 7.1.3, sax 1.6.1, tar 7.5.23, yallist 5.0.0 |
| BSD-2-Clause | @electron/osx-sign 1.3.3, @electron/windows-sign 1.2.2, dotenv 16.6.1, dotenv-expand 11.0.7, eslint-scope 9.1.2, espree 11.2.0, esrecurse 4.3.0, estraverse 5.3.0, esutils 2.0.3, http-cache-semantics 4.3.0, uri-js 4.4.1 |
| BSD-3-Clause | asn1js 3.1.0, bytestreamjs 2.0.1, duplexer2 0.1.4, esquery 1.7.0, fast-uri 3.1.9, global-agent 3.0.0, pkijs 3.4.3, roarr 2.15.4, source-map 0.6.1, sprintf-js 1.1.3 |
| ISC | @isaacs/fs-minipass 4.0.1, abbrev 4.0.0, at-least-node 1.0.0, cliui 8.0.1, flatted 3.4.4, fs.realpath 1.0.0, get-caller-file 2.0.5, glob 7.2.3, glob-parent 6.0.2, hosted-git-info 4.1.0, inflight 1.0.6, inherits 2.0.4, isexe 2.0.0, json-stringify-safe 5.0.1, lru-cache 6.0.0, minimatch 3.1.5, minimatch 3.1.5, minimatch 3.1.5, minimatch 5.1.9, minimatch 9.0.9, nopt 9.0.0, once 1.4.0, picocolors 1.1.1, proc-log 6.1.0, rimraf 2.6.3, semver 5.7.3, semver 6.3.2, semver 7.7.4, semver 7.8.6, signal-exit 3.0.7, which 2.0.2, which 5.0.0, which 6.0.1, wrappy 1.0.2, y18n 5.0.8, yallist 4.0.0, yargs-parser 21.1.1 |
| MIT | @cacheable/memory 2.2.0, @cacheable/utils 2.5.0, @electron-internal/extract-zip 1.0.8, @electron/asar 3.4.1, @electron/fuses 1.8.0, @electron/get 3.1.0, @electron/get 5.1.0, @electron/notarize 2.5.0, @electron/rebuild 4.2.1, @electron/universal 2.0.3, @eslint-community/eslint-utils 4.10.1, @eslint-community/regexpp 4.12.3, @keyv/bigmap 1.3.1, @keyv/serialize 1.1.1, @malept/flatpak-bundler 0.4.0, @noble/hashes 1.8.0, @peculiar/asn1-schema 2.11.1, @peculiar/json-schema 1.1.12, @peculiar/utils 2.0.3, @peculiar/webcrypto 1.7.2, @sindresorhus/is 4.6.0, @szmarczak/http-timer 4.0.6, @types/cacheable-request 6.0.3, @types/debug 4.1.13, @types/esrecurse 4.3.1, @types/estree 1.0.10, @types/fs-extra 9.0.13, @types/http-cache-semantics 4.2.0, @types/json-schema 7.0.15, @types/keyv 3.1.4, @types/ms 2.1.0, @types/node 24.19.2, @types/responselike 1.0.3, @xmldom/xmldom 0.8.15, acorn 8.19.0, acorn-jsx 5.3.2, agent-base 7.1.4, ajv 6.15.0, ajv 8.20.0, ansi-regex 5.0.1, ansi-styles 4.3.0, app-builder-lib 26.18.0, async 3.2.6, async-exit-hook 2.0.1, asynckit 0.4.0, aws4 1.13.2, balanced-match 1.0.2, balanced-match 1.0.2, balanced-match 1.0.2, balanced-match 1.0.2, balanced-match 1.0.2, balanced-match 4.0.4, base64-js 1.5.1, bluebird 3.7.2, boolean 3.2.0, brace-expansion 1.1.22, brace-expansion 1.1.22, brace-expansion 1.1.22, brace-expansion 2.1.8, brace-expansion 2.1.8, brace-expansion 5.1.0, buffer-from 1.1.2, builder-util 26.16.0, builder-util-runtime 9.7.0, cacheable 2.5.0, cacheable-lookup 5.0.4, cacheable-request 7.0.4, call-bind-apply-helpers 1.0.2, chalk 4.1.2, chromium-pickle-js 0.2.0, ci-info 4.3.1, ci-info 4.5.0, clone-response 1.0.3, color-convert 2.0.1, color-name 1.1.4, combined-stream 1.0.8, commander 5.1.0, commander 9.5.0, compare-version 0.1.2, concat-map 0.0.1, core-util-is 1.0.3, cross-dirname 0.1.0, cross-spawn 7.0.6, debug 4.4.3, decompress-response 6.0.0, deep-is 0.1.4, defer-to-connect 2.0.1, define-data-property 1.1.4, define-properties 1.2.1, delayed-stream 1.0.0, detect-node 2.1.0, dir-compare 4.2.0, dmg-builder 26.18.0, dunder-proto 1.0.1, electron 45.4.1, electron-builder 26.18.0, electron-builder-squirrel-windows 26.18.0, electron-publish 26.18.0, electron-winstaller 5.4.0, emoji-regex 8.0.0, end-of-stream 1.4.5, env-paths 2.2.1, env-paths 2.2.1, env-paths 3.0.0, err-code 2.0.3, es-define-property 1.0.1, es-errors 1.3.0, es-object-atoms 1.1.2, es-set-tostringtag 2.1.0, es6-error 4.1.1, escalade 3.2.0, escape-string-regexp 4.0.0, eslint 10.15.0, fast-deep-equal 3.1.3, fast-json-stable-stringify 2.1.0, fast-levenshtein 2.0.6, fdir 6.5.0, file-entry-cache 11.1.5, find-up 5.0.0, flat-cache 6.1.23, form-data 4.0.6, fs-extra 10.1.0, fs-extra 11.3.1, fs-extra 11.4.1, fs-extra 11.4.1, fs-extra 7.0.1, fs-extra 8.1.0, fs-extra 9.1.0, fs-extra 9.1.0, fs-extra 9.1.0, function-bind 1.1.2, get-intrinsic 1.3.0, get-proto 1.0.1, get-stream 5.2.0, globalthis 1.0.4, gopd 1.2.0, got 11.8.6, has-flag 4.0.0, has-property-descriptors 1.0.2, has-symbols 1.1.0, has-tostringtag 1.0.2, hashery 1.5.1, hasown 2.0.4, hookified 1.15.1, hookified 2.2.0, http-proxy-agent 7.0.2, http2-wrapper 1.0.3, https-proxy-agent 7.0.6, ignore 5.3.2, imurmurhash 0.1.4, is-extglob 2.1.1, is-fullwidth-code-point 3.0.0, is-glob 4.0.3, isarray 1.0.0, isbinaryfile 4.0.10, isbinaryfile 5.0.7, jiti 2.7.0, js-yaml 4.3.2, json-buffer 3.0.1, json-schema-traverse 0.4.1, json-schema-traverse 1.0.0, json-stable-stringify-without-jsonify 1.0.1, json5 2.2.3, jsonfile 4.0.0, jsonfile 4.0.0, jsonfile 6.2.1, keyv 4.5.4, keyv 5.6.0, lazy-val 1.0.5, levn 0.4.1, locate-path 6.0.0, lodash 4.18.1, lowercase-keys 2.0.0, matcher 3.0.0, math-intrinsics 1.1.0, mime 2.6.0, mime-db 1.52.0, mime-types 2.1.35, mimic-response 1.0.1, mimic-response 3.1.0, minimist 1.2.8, minizlib 3.1.0, mkdirp 0.5.6, ms 2.1.3, natural-compare 1.4.0, node-abi 4.43.0, node-api-version 0.2.1, node-gyp 12.4.0, node-int64 0.4.0, normalize-url 6.1.0, object-keys 1.1.1, optionator 0.9.4, p-cancelable 2.1.1, p-limit 3.1.0, p-locate 5.0.0, path-exists 4.0.0, path-is-absolute 1.0.1, path-key 3.1.1, pe-library 0.4.1, picomatch 4.0.7, plist 3.1.0, postject 1.0.0-alpha.6, prelude-ls 1.2.1, prettier 3.10.1, process-nextick-args 2.0.1, progress 2.0.3, promise-retry 2.0.1, proper-lockfile 4.1.2, pump 3.0.4, punycode 2.3.1, pvtsutils 1.3.6, pvutils 1.2.0, qified 0.10.1, quick-lru 5.1.1, read-binary-file-arch 1.0.6, readable-stream 2.3.8, require-directory 2.1.1, require-from-string 2.0.2, resedit 1.7.2, resolve-alpn 1.2.1, responselike 2.0.1, retry 0.12.0, safe-buffer 5.1.2, semver-compare 1.0.0, serialize-error 7.0.1, shebang-command 2.0.0, shebang-regex 3.0.0, simple-update-notifier 2.0.0, source-map-support 0.5.21, stat-mode 1.0.0, string-width 4.2.3, string_decoder 1.1.1, strip-ansi 6.0.1, supports-color 7.2.0, temp 0.9.4, temp-file 3.4.0, tiny-async-pool 1.3.0, tinyglobby 0.2.17, tmp 0.2.7, tmp-promise 3.0.3, type-check 0.4.0, undici 6.29.1, undici 7.30.2, undici-types 7.24.6, universalify 0.1.2, universalify 0.1.2, universalify 2.0.1, unzipper 0.12.5, util-deprecate 1.0.2, webcrypto-core 1.9.2, word-wrap 1.2.5, wrap-ansi 7.0.0, xmlbuilder 15.1.1, yargs 17.7.3, yocto-queue 0.1.0 |
| Python-2.0 | argparse 2.0.1 |
| WTFPL | truncate-utf8-bytes 1.0.2 |
| WTFPL OR ISC | sanitize-filename 1.6.5 |

</details>

This inventory records declared metadata for 358 development entries. Packaging evidence above covers the runtime closure.

### Startup paths and retrieval

- Set the production main entry point’s startup argument to an existing PDF with a spaced, Unicode filename. The renderer reported the expected matching title and a non-null path. The separate packaged executable accepted a space-containing argument and stayed running, but the host exposed no native window title. Explorer association and second-instance handoff remain unverified. Automatic approval review rejected a packaged debug-port launch as blocked by policy. The audit used ordinary startup probes instead.
- A duplicate-text retrieval fixture returned both expected page numbers but assigned identical preset coordinate boxes to both matches. With a no-text indexed page and a fixture provider, Docly generated zero retrieval chunks, sent the irrelevant question to the provider with no tools, and surfaced the response. The first standalone probe required a no-op DOM status hook, then reproduced these results. The code does not enforce a pre-request refusal for that condition. Actual model refusal and visual citation placement beyond existing tests are unverified.

### Thirty-minute PDF session

The isolated Electron soak completed 358 cycles over 30 minutes. Each cycle opened a generated 12-page PDF, requested a zoom change and reset, then closed its tab. Across 36 samples after close, the DOM ranged from 1,918 to 1,968 nodes, open tabs were zero, and one canvas remained after the first sample of two. The reported heap moved from 17.1 MB to 18.2 MB. No monotonic DOM growth was observed. This was a coarse heap reading with requested garbage collection, not a heap snapshot or proof of leak absence. Edit, undo and redo were exercised in the separate 20-cycle probe rather than every soak cycle.

## Unverified checks

Native Explorer drops, an older-version upgrade, a clean Windows account, file associations, mixed-DPI monitors, full screen-reader coverage, component contrast, disk-full and network drives are still unverified. The production-boundary review used source evidence and ordinary document probes. Active security payloads and exploit reproductions were excluded. Live prompt-injection model behavior remains unverified.

## Overnight follow-up on overnight/2026-11-26

Phase A observations above describe the historical audit target. Phase B addressed the critical native filesystem IPC boundary and upgraded PDF.js. The overnight verification reran the native picker and grants test, patched PDF.js checks, renderer path policy, and ordinary literal-text cases. The full list of overnight fixes and before/after evidence is in [Overnight progress](../overnight/PROGRESS.md).

- Native Windows save now retains a previous-version backup and writes the new content atomically. The locked, read-only and long Unicode path fixture preserved originals on rejected saves and successfully wrote a path longer than 260 characters.
- A test killed Electron after a real journal update, relaunched with the same isolated profile, and restored a PDF text edit. An independent AcroForm fixture confirmed that an unsaved field value was journaled and restored into the interactive control.
- Unedited native PDF Save preserves source bytes. Signed PDFs warn on opening, and a rewrite requires confirmation. Encrypted source bytes remain encrypted and export is blocked.
- The independent 200-page generated fixture measured 211 ms to the first canvas and a 16.8 ms p95 frame interval. It retained four canvases at the end of the page-jump workload and zero after tab close. Peak sampled working sets were 221,864 KiB renderer and 379,220 KiB GPU.
- Chromium reported nine named buttons and zero unnamed buttons in its hub accessibility tree. The 12 Tab inputs sampled 11 distinct positions. Full assistive technology and display scaling checks remain open.
- Native Office round trips, disk-full verification, complete recovery of unsaved objects, signing and clean Windows verification remain open. See the [format support matrix](../support-matrix.md) and [morning report](../overnight/MORNING_REPORT.md).

Release checks at application revision ae725fd passed 53/53 three times, with green lint and an unsigned unpacked Windows build. Two 30-minute soak runs completed 387 and 388 cycles, with zero canvases remaining after tab close in every sample. The final generated 200-page probe recorded 199 ms to the first canvas and a 16.7 ms p95 frame interval. See the linked morning report for scope and remaining release gaps.

## Native Office continuation on overnight/2026-11-26

Native Open now validates standard DOCX, XLSX and PPTX packages and shows read-only previews. Native Save copies the original package without rewriting it. The Electron regression opens compressed fixtures through the picker, verifies the preview and format-specific save dialog, compares the saved bytes, reopens the copy and restores it from the journal. Imported Office editing and external application interoperability remain outside this check. See the [support matrix](../support-matrix.md).

The continuation also verifies an injected ENOSPC during replacement, makes recovery-journal write failures visible, and restores PDF ink strokes and editable sticky notes. P2 began by disabling unsupported export controls in native Office previews. The [progress log](../overnight/PROGRESS.md) records the individual red and green runs.

The latest overnight continuation verified byte-exact copies in Microsoft Word, Excel, and PowerPoint, and restored placed signature images and PDF shape geometry from the recovery journal. The P2 command audit added quick-access registry bindings and repaired the signature rotation handle. The subsequent 128 MiB disposable VHD verification closed the remaining full-volume case. At 147,456 bytes free the backup failed. At 5,390,336 bytes free the backup committed before replacement failed. In both cases the original remained byte-identical, and a retry passed after freeing space. The VHD was detached and removed. See the [progress log](../overnight/PROGRESS.md).
