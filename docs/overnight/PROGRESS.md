# Overnight progress

Branch `overnight/2026-11-26`. Rollback tag `pre-overnight` points to `183127d`. An inherited `KNOWN_ISSUES.md` edit was present when the branch was created.

| Priority | Status | Commit and evidence |
| --- | --- | --- |
| P0 Audit fixes, mutation tests and native path handling | done | P0 fixes and evidence are recorded below. 43/43 on the first verification pass. |
| P1 Atomic saves, crash recovery, format support and soak | done | Byte-exact Office round trips passed in Word, Excel, and PowerPoint. Recovery covers text, forms, ink, notes, placed signatures, and shapes. Native overwrite behavior passed both failure points on the disposable full-volume test. |
| P2 Feature and contract completeness | in progress | Began by disabling unsupported exports in read-only Office tabs. Contract and PDF ribbon suites passed. |
| P3 Local AI polish and privacy | todo | Existing loopback tests are part of the baseline. |
| P4 Original Docly pet | todo | Starts after P3. |
| P5 Visual design and accessibility | todo | Starts after P4. |
| P6 Release engineering and documentation | todo | Installer execution, registry changes, signing and hosted services are outside this mission's operating boundaries. |
| P7 Stretch | todo | Starts after P0–P6 are green. |

## Resume

Keep test profiles, generated fixtures and logs under the ignored `dist/overnight/` directory. Start with the first incomplete priority. Run `npm run lint` and the relevant suite before a commit, then the entire suite at a priority transition. Check `docs/overnight/DECISIONS.md` for operating boundaries.

## P0 checkpoints

- `8606f55` moved test and diagnostic fixtures out of host profile paths and corrected the Ollama inventory gate. The path scan failed on 13 files before the fix. It passed afterward. The full run before correcting the AI gate failed 40/41 because it expected three installed models on an empty daemon. The corrected gate exercises the empty state, a real client pull, model refresh and both stream chunks.
- `722ba6e` limits PDF annotation links to HTTP(S). The test observed two unsupported annotations before the fix and only the permitted URL in both the editor and emitted PDF afterward.
- `8a4a329` makes a failed model pull report failure. The 503 fixture previously changed the installed list and selected model. The regression now verifies both stay intact and that no success progress is reported.
- `574fd8f` keeps encrypted source bytes encrypted. The real encrypted fixture previously opened and exported decrypted bytes. The revised gate observes wrong-password feedback, a readable page with the right password, retained encryption, and an explicit export block.
- `dist/overnight/p0-release-1.log` reports 43/43 suites passing, including the Unicode file picker, recent-file byte reload, the production file URL boundary, and the native filesystem selection-grant test. Subsequent runs are recorded below. Lint passed, and the unpacked Windows archive passed both release content regressions.
- The baseline soak was stopped after the renderer working set moved from 171,212 KiB to 1,330,656 KiB after 118 cycles. Every sampled tab count was zero. The sample showed stable JavaScript heap readings and substantial process growth, so the next step is to test and fix PDF worker teardown before repeating the sustained workload.

## P1 checkpoints

| Finding | Commit | Regression before and after |
| --- | --- | --- |
| PDF workers and stale canvases survived closed tabs | b14cf5b | The tab lifetime test saw both loading tasks still active, the wrong proxy on the remaining tab, and one leftover canvas. The fixed test restores the correct proxy and leaves zero canvases. Related suites passed 6/6. |
| Missing primary study store bypassed a valid backup | b36bef6 | The read returned null before the fix and the previous journal version afterward. |
| Native overwrite did not retain previous bytes | dce4769 | The test observed zero backups after an overwrite. It now compares the previous and replacement bytes, rejects a directory, and verifies no temporary file remains. |
| Unedited PDF Save rewrote the file | 3dc7749 | The native save changed the generated fixture bytes. It now preserves them exactly. |
| PDF text changes in the journal were invisible after a crash | 3422ca3 | The abrupt-exit fixture found the edit on disk but failed to observe it after relaunch. It now reads the restored edit from the rendered page. |
| An edit after the initial journal write did not schedule autosave | 7a3763e | The delayed-edit crash fixture timed out waiting for the new text. It now sees the updated journal, kills Electron and restores the text after relaunch. |
| Signed PDFs lacked a warning before editing | 119a6b5 | Opening a fixture containing a signature field emitted no warning before the fix. It now warns on open. Edited export still asks for confirmation and an unchanged native save copies bytes. |
| The recovery dialog interpreted document titles as markup | cda7013 | The text-display fixture rendered an emphasis tag before the fix. It now displays the complete literal title. |

- P0 full logs record 43/43, 43/43 and 44/44. The third run includes the first P1 regression.
- The baseline soak ended after 118 cycles and about 544 seconds at 1,330,656 KiB renderer working set. The first post-fix soak completed 1,800,008 ms, 387 cycles and 39 chat responses. Renderer working set ranged from 159,492 to 168,356 KiB. DOM count stayed at 1,849, heap samples were 10.0 to 13.4 MB, and every closed-tab canvas sample was zero. The repeat is recorded separately.
- The standalone release probe measured 211 ms to the first canvas on a generated 200-page PDF, p95 frame interval 16.8 ms, peak renderer 221,864 KiB and peak GPU 379,220 KiB. Four canvases remained after the page-jump workload and zero after close. In the hub, Chromium reported nine named buttons and 12 keyboard Tab inputs sampled 11 distinct positions.
- At the first checkpoint, native Office formats were unavailable. The continuation below records byte-exact Office verification. Full interrupted-write and recovery coverage remain open.

| P1 continuation | Commit | Regression before and after |
| --- | --- | --- |
| Windows sharing violations were shown as raw errors | 2745672 | Real lock preserved the original, but the raw EPERM output gave no recovery action. The same fixture now sees actionable guidance. |
| Unsaved PDF form values disappeared on recovery | 379bd31 | The dialog restored an empty field and an unmodified flag before the fix. Afterward the real AcroForm value and the modified flag survive the journal round trip. |
| Read-only and long Unicode verification | 4998ea9 | A generated read-only original was preserved and a Unicode destination over 260 characters accepted the exact replacement bytes. |

Independent Windows picker, ribbon, command contract, and defensive security checks passed 8/8 suites in dist/overnight/independent-release.log. The button contract measures registered handlers and sampled effects. It is narrower than a real pass over every ribbon control.

## Release reruns

- All eight mutations missed by the original contract now trip a targeted assertion. The six formatting, sort, shape and text-box mutations failed the contract. Disabling Save failed DATA-01. Disabling the unavailable Word export command also failed DATA-02 because its warning disappeared. The unmodified contract and DATA-01/DATA-02 passed.
- The standalone Electron network probe checked six production request-policy decisions and five CSP expectations without attempting an external connection.
- The first final suite batch encountered ENOSPC. The recovery batch used space reclaimed from superseded generated builds and completed test caches. The final unpacked Windows build passed REL-04 for 27 runtime assets and REL-07 for archive exclusions. Lint passed with zero warnings.

- ae725fd constrained native PDF Save to the actual format. Before the change the dialog listed DOCX, XLSX, PDF, HTML and TXT, and a DOCX destination received PDF bytes. After the change it lists only PDF, rejects the unsupported extension, writes no file, and shows actionable feedback. The native grant and ordinary PDF save controls passed in the same 4/4 run.
- The recovery batch completed three 52/52 runs. A fresh three-run batch covers 53 suites after ae725fd. The locked-file, path and form regressions are included.

- The three exact full runs after ae725fd finished 53/53, 53/53 and 53/53. Final package verification passed REL-04 and REL-07. The repeated 200-page probe measured 199 ms first canvas, 16.7 ms p95 frame interval, 224,832 KiB peak renderer and 320,744 KiB peak GPU. No canvases remained after closing the tab. The final independent network and hub probes passed.

- The repeat soak completed 1,800,010 ms, 388 cycles and 39 chat responses. Renderer working set ranged from 161,152 to 171,844 KiB and ended at 166,972 KiB. Peak GPU was 345,328 KiB. DOM count stayed at 1,849, JavaScript heap samples were 10.0 to 13.4 MB, and every closed-tab canvas sample was zero. The repeat started before ae725fd and did not use native Save.

## Native Office continuation

| Finding | Commit | Red and green |
| --- | --- | --- |
| DOCX Open and Save | a0fff56 | Native Open returned null. The compressed fixture now opens, previews text, saves byte-exactly, and reopens. |
| XLSX Open and Save | 38ab2e3 | Native Open returned null. The preview now lists sheet names and the native copy matches byte for byte. |
| PPTX Open and Save | 0a592de | Native Open returned null. The preview now shows the slide count and the unchanged native copy reopens. |
| Native Office session recovery | 2e6864a | Recovery returned an empty editable DOCX tab. Native packages now reopen read-only in all three formats. The existing PDF crash test timed out once and passed on retry. |
| Unsupported export controls (P2) | 99f70d4 | The text export card was enabled in native Office previews. It is now disabled with a read-only reason and native Save remains enabled. |

- d8bda8c verifies raw-deflate package entries. 6ea2670 injects ENOSPC at replacement and confirms the existing file survives, the temporary file is removed, and the error says what to try. A real full-volume save and recovery of every unsaved edit type are still unverified.
- The P2 contract suite passed 8/8 and the PDF ribbon suite 7/7. The contract inventory still lists eight controls without a command registration and is narrower than an exhaustive effect audit.

### Recovery and release continuation

| Finding | Commit | Regression evidence |
| --- | --- | --- |
| A journal write failure was silent | 63f3a3b | The real IPC error initially produced zero warnings. The app now reports one warning while the error persists and preserves the existing state. |
| An occluded fixture window could delay a crash test update | 95dc959 | The edit stage timed out with only the initial snapshot written. Three unthrottled fixture runs passed with the original assertions and process kill. |
| Session recovery dropped PDF ink | 8db82be | The pointer fixture recorded one stroke but restored zero and cleared the dirty state. After the fix, the model and rendered path both contain the restored stroke and the document is modified. Legacy PDF snapshot keys are retained. |

| The AcroForm fixture stalled when its window was occluded | 2c5ce35 | Three targeted reruns with throttling disabled passed the original field and journal assertions. |
| Session recovery dropped sticky note edits | f5c31bc | The note text changed in memory but did not reopen. The same test now restores the edited note and the dirty flag. |
| Multiple native Electron fixtures stalled during unattended runs | 8b5a3ef | Timed-out cases were isolated to native windows. Test-only renderer switches kept the four targeted fixtures responsive with their original assertions. |
| Corruption of the primary session snapshot lost its previous generation | e45e58a | A malformed primary returned no session. Recovery now reads the previous generation, and discarding clears both snapshots. |

The interrupted application-save case used an injected filesystem error inside the isolated test process. Separately, the workspace volume filled during a full suite. That incomplete run is excluded from clean results. Space was reclaimed from generated caches and superseded build files, while preserving fixture documents, logs and the current build.

### Release verification

- Final application revision e45e58a passed 58/58 suites in each of three runs. Logs are under dist/overnight/office-release-verified-1.log through office-release-verified-3.log. Lint passed with zero warnings.
- The unsigned unpacked Windows package passed both archive checks, including 27 runtime assets. The packaged main, Office reader, recovery and annotation modules matched the checked-out source bytes.
- The standalone network probe passed six request-policy cases and five CSP expectations. The hub sample inspected nine named buttons and traversed 11 distinct positions using 12 Tab inputs. The 200-page PDF first canvas took 198 ms, with a 16.7 ms p95 frame interval and zero canvases after close.
- At this checkpoint, full-volume and external Office validation and signature and shape recovery were open. The continuation below records subsequent fixes and results.
- Two 30-minute PDF soaks completed. The first ran 388 cycles and the repeat ran 387. Each received 39 chat responses. The renderer working-set ranges were 160,332 to 169,096 KiB and 162,408 to 170,828 KiB. Both held at 1,852 sampled DOM nodes and zero closed-tab canvases. Heap ranged from 10.0 to 14.3 MB and 10.0 to 13.4 MB, respectively. The harness checks nonempty chat responses, which can include fallback output. Both runs started before the final main-process session backup change. The soak does not use the main-process journal path, which passed its own regression on the final revision.

## Signature, shape, and external Office continuation

| Finding | Commit | Red and green |
| --- | --- | --- |
| Placed PDF signature recovery | ca42b6c | Restore returned no signature, image, position, or rotation. Now it restores the same image and geometry and marks the document modified. |
| PDF shape recovery | a6268be | Restore returned an empty shape list. Rectangle, ellipse, line, and arrow now return at their original dimensions and position. |
| Quick-access registry wiring (P2) | 6dfdc34 | Save, Undo, and Redo lacked registry bindings and Undo and Redo looked enabled in read-only previews. All three now follow the registry, with editing actions disabled in previews. |
| Signature rotation handle (P2) | 5b6f4c1 | Dragging the handle left the stored angle at zero. A quarter-turn now appears on screen and the saved angle matches. The assertion allows less than one degree of integer-pointer rounding. |

Microsoft Office verification (004d2b1) passed for all three formats. Word reopened the original text, Excel reopened the sheet with its formula and evaluated result, and PowerPoint reopened the slide title. The native regression also compared every byte before the Office reopens. The opt-in PowerShell test uses isolated generated files.

Actual full-volume saves remain unverified. There is no disposable writable volume available, the workspace process is not elevated, and no existing WinFsp or Docker volume was available. The shared workspace and unrelated volumes were left available. The existing fault-injection test verifies ENOSPC at the replacement call, original-file preservation, cleanup, and feedback.

### Release verification

- Application revision 5b6f4c1 passed 62/62 suites on each of the three final runs. The earlier run stopped at 60/61 because a test could not create its temporary directory on the then-full workspace volume. That setup failure did not exercise the native save path. Generated caches were reclaimed before the clean reruns.
- Lint, the unsigned unpacked Windows build, both archive checks, the six network-policy cases, and five CSP cases passed. The checked packaged sources for the quick-access and recovery changes match the workspace.
- The 200-page PDF probe measured 245 ms to the first canvas and a 16.8 ms p95 frame interval, with zero canvases after close. The hub sample found nine named buttons and 11 distinct positions over 12 Tab inputs.
- The 30-minute PDF soak completed 387 cycles and 39 chat responses. Renderer working set ranged from 148,468 to 154,084 KiB, sampled heap from 10 to 14.3 MB, and closed-tab canvases stayed at zero. The soak began before the rotation-handle change and did not exercise that handle. The rotation regression and all three final full suites exercised the updated code.

## P1 full-volume completion

The 128 MiB disposable NTFS VHD test passed using the production Electron save IPC, with no filesystem errors injected. At 147,456 bytes free, the backup failed. At 5,390,336 bytes free, the backup committed and its original bytes matched, then the replacement failed. Both cases preserved the original, reported insufficient space, and left no temporary files. Freeing space allowed the retry to succeed and its complete replacement bytes matched. The elevated helper detached and removed the VHD after the test.

This closes the remaining P1 full-volume verification. The external Office and signature and shape results are recorded in the preceding section.

P2 red/green for d619eaf. Backstage Open originally called the picker but failed the registry binding assertion. Once bound to the shared command, one click opens the picker once and closes backstage. The targeted registry, contract, and native open/drop suites passed.

### Release verification after P1 closure

Application revision d619eaf passed 63/63 suites in each of three runs. Lint, the unsigned unpacked Windows build, both archive checks, six network-policy decisions, and five CSP expectations passed. The 200-page PDF reached its first canvas in 244 ms, with a 16.7 ms p95 frame interval and zero canvases after close. The hub sample found nine named buttons and 11 distinct positions over 12 Tab inputs.

The 30-minute soak completed 388 cycles and 39 chat responses. Renderer working set ranged from 144,068 to 151,012 KiB, with zero closed-tab canvases in every sample.

## P2 Framer workspace in Electron

The local Home and editor now use the Framer layout. The file library shows real recent files, with search, PDF and Office filters, and local stars. The reader uses the existing document renderer and native commands for Save, page navigation, zoom, and recovery. The uploaded logo files remain separate.

The new end-to-end test initially failed because the Electron window had no file library. It now opens a native PDF through the new controls, filters and stars the recent file, changes page, saves an unchanged copy through Electron IPC, and restores the saved document and canvas from the journal. The picker/drop, Office round-trip, abrupt PDF crash and journal-backup tests also passed. Both reviewed visual baselines were updated for the new layout. Their existing thresholds matched at 0.00% on rerun.

Final verification passed 64/64 suites, lint, the unsigned Windows build, both archive checks, and the network and CSP probes. The accessibility probe found 13 named Home buttons and 12 distinct keyboard stops. The 200-page PDF reached its first canvas in 315 ms, with zero canvases after close. The desktop and compact screenshots were reviewed in Electron.
