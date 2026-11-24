# Docly morning report

## 1. Summary

1. The overnight branch is overnight/2026-11-26. The rollback tag is pre-overnight at 183127d.
2. P0 closed the overnight test portability, PDF link, model-pull and encrypted-source findings.
3. P1 fixed PDF worker release when tabs close and restore the remaining tab.
4. A real Windows file lock preserved the original and now gives actionable save feedback.
5. Native PDF overwrites retain a backup. Unedited PDF saves preserve the original bytes.
6. Abrupt Electron termination and relaunch recovered a text edit. A separate journal round trip restored an unsaved AcroForm value.
7. Signed PDFs warn on open. Encrypted PDF export remains blocked.
8. Native DOCX, XLSX and PPTX round trips remain unavailable.
9. The app has an unpacked Windows build. Signed installers and clean Windows verification remain open.
10. Docly is not ready for launch. P1 is partial and P2 through P7 are pending.

## 2. Priority status

| Priority | Status | Evidence |
| --- | --- | --- |
| P0 Audit and portability | done | 8606f55, 722ba6e, 8a4a329, 574fd8f. The first two corrected full runs passed 43/43. A later run including the first P1 regression passed 44/44. The native Windows Unicode picker and read-grant tests passed. |
| P1 Data safety and stability | in progress | b14cf5b PDF lifetime, b36bef6 study backup, dce4769 PDF overwrite backup, 3dc7749 byte-exact no-edit Save, 3422ca3 crash replay, 7a3763e autosave timing, 119a6b5 signed warning, cda7013 literal recovery titles, 2745672 native locked-save error, 379bd31 form recovery, 4998ea9 read-only and long Unicode path tests. See PROGRESS.md for individual red and green evidence. |
| P2 Core feature completeness | todo | The command contract and ribbon suites ran. Full real Office support, redaction, formula reference coverage, and the other requested features remain pending. |
| P3 Local AI polish | todo | Existing transport coverage and the P0 failed-pull fix passed. No new real-model chat quality or hostile-file test was run. |
| P4 Original pet | todo | No art, assets or feature work added. |
| P5 Visual design and accessibility | todo | The independent hub sample passed with nine named buttons and 12 keyboard Tab inputs across 11 distinct positions. Full app, assistive technology and DPI acceptance remain pending. |
| P6 Release | todo | Unpacked Windows packaging verified with existing dependencies. Installer, signing, update feed and clean machine steps remain pending. |
| P7 Stretch | todo | Gated on P0 through P6. |

## 3. Review these changes

- 722ba6e limits PDF link annotations to HTTP and HTTPS destinations without embedded credentials.
- 574fd8f keeps encrypted PDF source bytes encrypted and uses decrypted bytes only for rendering.
- b14cf5b binds PDF.js loading tasks to the owning tab and destroys them when that tab closes.
- dce4769 makes native overwrite depend on successfully writing a separate previous-version backup to the selected folder. Previous versions can accumulate.
- 3dc7749 copies original bytes for native Save when there are no pending document changes. Export retains its separate rewriting behavior.
- 3422ca3 and 7a3763e restore journaled text visually and schedule a fresh journal after edits.
- 119a6b5 warns before editing recognized digital signatures. The warning does not authenticate a signer.
- cda7013 renders recovery document names using text nodes. 2745672 gives actionable filesystem error messages.

## 4. Failures and verification gaps

- Native Office round trips are blocked by unavailable import and save. Use the Open dialog with a local DOCX, XLSX or PPTX fixture. The app rejects the format. See docs/support-matrix.md.
- The first soak reached 1,330,656 KiB renderer working set in 118 cycles and was stopped. Reproduce with the standalone tests/overnight-soak.js harness and inspect the JSON samples. The current branch includes the teardown fix.
- Actual disk-full, every edit type during a crash, and external viewer interoperability still require verification. A real Windows lock and representative read-only and long Unicode paths passed.
- No active exploit reproduction was run. Ordinary literal-text and filesystem policy regressions cover the corresponding defensive controls.
- Full keyboard and screen reader checks, installer execution, file association registration and clean Windows packaging were outside the verified test set.

## 5. Decisions

- Keep generated data and logs under the ignored dist directories. Use a short-lived loopback mock for the reproducible Ollama client acceptance tests.
- The first inherited baseline reached read calls for two PDFs outside the repository. The run is excluded from verification. The PDFs were not modified or copied. Generated fixture paths replace the host-specific paths.
- Use the repo's installed Electron for offline unpacked packaging. No new production dependencies or assets were added.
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
