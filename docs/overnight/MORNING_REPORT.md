# Docly morning report

This report records the first overnight checkpoint. See [Overnight progress](PROGRESS.md) for the native Office continuation and its release results.

## 1. Summary

1. The overnight branch is overnight/2026-11-26. The rollback tag is pre-overnight at 183127d.
2. P0 closed the overnight test portability, PDF link, model-pull and encrypted-source findings.
3. PDF tabs release their workers on close. Two 30-minute soaks completed 387 and 388 cycles, with 39 chat responses each.
4. A real Windows file lock preserved the original and now gives actionable save feedback.
5. Native PDF Save preserves unedited bytes, backs up overwrites and rejects mislabeled destinations.
6. Abrupt Electron termination and relaunch recovered a text edit. A separate journal round trip restored an unsaved AcroForm value.
7. Signed PDFs warn on open. Encrypted PDF export remains blocked.
8. Native DOCX, XLSX and PPTX round trips remain unavailable.
9. The final application revision passed 53/53 suites three times, lint and unpacked Windows archive checks.
10. Docly is not ready for launch. P1 is partial and P2 through P7 are pending.

## 2. Priority status

| Priority | Status | Evidence |
| --- | --- | --- |
| P0 Audit and portability | done | 8606f55, 722ba6e, 8a4a329, 574fd8f. The first two corrected full runs passed 43/43. A later run including the first P1 regression passed 44/44. The native Windows Unicode picker and read-grant tests passed. |
| P1 Data safety and stability | in progress | b14cf5b PDF lifetime, b36bef6 study backup, dce4769 PDF overwrite backup, 3dc7749 byte-exact no-edit Save, 3422ca3 crash replay, 7a3763e autosave timing, 119a6b5 signed warning, cda7013 literal recovery titles, 2745672 native locked-save error, 379bd31 form recovery, 4998ea9 read-only and long Unicode path tests, ae725fd native save format check. See PROGRESS.md for individual red and green evidence. |
| P2 Core feature completeness | todo | The command contract and ribbon suites ran. Full real Office support, redaction, formula reference coverage, and the other requested features remain pending. |
| P3 Local AI polish | todo | Existing transport coverage and the P0 failed-pull fix passed. No new real-model chat quality or hostile-file test was run. |
| P4 Original pet | todo | No art, assets or feature work added. |
| P5 Visual design and accessibility | todo | The independent hub sample passed with nine named buttons and 12 keyboard Tab inputs across 11 distinct positions. Full app, assistive technology and DPI acceptance remain pending. |
| P6 Release | todo | Unpacked Windows packaging verified with existing dependencies. Installer, signing, update feed and clean machine steps remain pending. |
| P7 Stretch | todo | Gated on P0 through P6. |

### Soak checks

| Run | Duration | Cycles | Chat responses | Renderer working set range | Peak GPU |
| --- | --- | --- | --- | --- | --- |
| First post-fix | 30:00 | 387 | 39 | 159,492 to 168,356 KiB | 323,892 KiB |
| Repeat | 30:00 | 388 | 39 | 161,152 to 171,844 KiB | 345,328 KiB |

Both runs sampled 1,849 DOM nodes, 10.0 to 13.4 MB JavaScript heap, and zero closed-tab canvases. Chat checks assert that the router returned text, which can include its fallback. They do not establish live-model answer quality. The repeat started before the final native save-format fix and did not exercise native Save.

### Release checks

- Full suite on application revision ae725fd passed 53/53 in each of three runs. See dist/overnight/verified-ae725fd-1.log through verified-ae725fd-3.log.
- Lint passed with zero warnings. The unsigned unpacked Windows build passed the 27-runtime-asset REL-04 check and the archive exclusions in REL-07.
- All eight mutations that escaped the original audit failed a targeted assertion on rerun. Contract, ribbon, native picker and defensive IPC checks passed. The separate network-policy probe passed six production decisions and five CSP expectations without sending external requests.
- The final 200-page probe reached its first canvas in 199 ms with a 16.7 ms p95 frame interval. Samples peaked at 224,832 KiB renderer and 320,744 KiB GPU. Four canvases remained after page jumps and zero after tab close.
- The final hub sample inspected nine named buttons and used 12 Tab inputs across 11 distinct positions. Full screen reader and DPI verification remains open.

## 3. Review these changes

- 722ba6e limits PDF link annotations to HTTP and HTTPS destinations without embedded credentials.
- 574fd8f keeps encrypted PDF source bytes encrypted and uses decrypted bytes only for rendering.
- b14cf5b binds PDF.js loading tasks to the owning tab and destroys them when that tab closes.
- dce4769 makes native overwrite depend on successfully writing a separate previous-version backup to the selected folder. Previous versions can accumulate.
- 3dc7749 copies original bytes for native Save when there are no pending document changes. Export retains its separate rewriting behavior.
- 3422ca3 and 7a3763e restore journaled text visually and schedule a fresh journal after edits.
- 119a6b5 warns before editing recognized digital signatures. The warning does not authenticate a signer.
- cda7013 renders recovery document names using text nodes. 2745672 gives actionable filesystem error messages. ae725fd prevents a PDF from saving under an Office or text extension.

## 4. Failures and verification gaps

- Native Office round trips are blocked by unavailable import and save. Use File > Open, choose All Files, and select a local DOCX, XLSX or PPTX fixture. The app rejects the format. See docs/support-matrix.md.
- The first soak reached 1,330,656 KiB renderer working set in 118 cycles and was stopped. Reproduce with the standalone tests/overnight-soak.js harness and inspect the JSON samples. After the teardown fix the first 30-minute rerun peaked at 168,356 KiB renderer working set and left zero closed-tab canvases in every sample.
- Actual disk-full, every edit type during a crash, and external viewer interoperability still require verification. A real Windows lock and representative read-only and long Unicode paths passed.
- No active exploit reproduction was run. Ordinary literal-text and filesystem policy regressions cover the corresponding defensive controls.
- Full keyboard and screen reader checks, installer execution, file association registration and clean Windows packaging were outside the verified test set.

## 5. Decisions

- Keep generated data and logs under the ignored dist directories. Use a short-lived loopback mock for the reproducible Ollama client acceptance tests.
- The first inherited baseline reached read calls for two PDFs outside the repository. The run is excluded from verification. The PDFs were not modified or copied. Generated fixture paths replace the host-specific paths.
- Use the repo's installed Electron for offline unpacked packaging. No new production dependencies or assets were added. Early final-suite attempts hit ENOSPC. Reclaimed space from superseded generated binaries and browser caches while preserving test logs and the final build.
- Preserve the inherited KNOWN_ISSUES.md edit. See DECISIONS.md for details.

## 6. First 15 minutes by hand

1. Open an ordinary PDF from Explorer, drag another into Docly, and reopen one from Recent.
2. Edit text and an AcroForm field. Save over a disposable copy, open the resulting PDF and backup in a second viewer, and compare both.
3. Kill Docly after the edit autosaves. Relaunch and use Restore Session. Verify the visible text and form entry.
4. Open a signed and an encrypted PDF. Check the signature warning, password behavior and blocked encrypted export.
5. Start Ollama separately with a local model and try one document question, a citation jump and cancellation.
6. On a clean Windows test machine, install and uninstall the release candidate once a signed build is available.

## 7. Human-only release steps

Obtain a Windows signing certificate, configure electron-builder signing with protected credentials, build and timestamp the NSIS and portable artifacts, and validate the signature. Host the update feed and artifacts, then verify downgrade protection and an update from the previous release. Test install, upgrade, portable relocation, file associations, SmartScreen and uninstall on clean Windows 10 and 11 machines.

## 8. Rollback

Use git switch --detach pre-overnight to inspect the starting version without rewriting the branch. Revert an individual fix with git revert followed by its commit hash from the table. Revert dependent commits newest first. The tag predates the inherited uncommitted KNOWN_ISSUES.md edit.
