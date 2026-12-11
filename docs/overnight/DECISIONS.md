# Overnight decisions

- The rollback tag marks the inherited commit `183127d`. It cannot capture the already-uncommitted known-issues edit, which is preserved on the overnight branch.
- Treat the bounded loopback HTTP process spawned by the existing test runner as test infrastructure. The mission does not permit installing or changing system services.
- Keep generated profiles, fixture bytes, test logs and build output inside the repository. Use existing locally installed dependencies. Avoid installer execution because it can write registry keys and install outside the repository.
- Run defensive security checks using ordinary fixtures and policy assertions. Crafted attack files and exploit reproductions are outside the verification plan.
- Proceed in queue order. Existing historical test claims are references for comparison and require current verification.

- The first baseline run used an inherited Phase 1 suite that referenced two PDFs in Downloads. That run reached the reads and is excluded from verification. No external fixture data was modified or copied into the repository. The portable fixture regression found 13 test and diagnostic files with absolute Windows profile paths. Those references now use generated PDF inputs and repository-local artifacts.
- The old Ollama gate expected at least three model options, even though the current UI intentionally shows an empty-state option on a daemon without models. The corrected gate uses a transport fixture and exercises the actual client and UI through empty, pull, refresh and streamed chat states. It does not start Ollama or pull a real model.
- The encrypted PDF gate now exercises the real wrong-password path and checks that the original bytes stay encrypted. It enforces the existing policy that encrypted sources cannot be saved or exported, including when a caller supplies the password directly.
- For package verification, use the repository's installed Electron distribution and an unpacked Windows build. The overnight environment forbids the external downloads that installer tooling may require. Unpacked ASAR checks do not establish NSIS or portable installer compliance.

- For native PDF overwrites, give each previous version a unique backup in the chosen folder. A backup failure aborts the replacement. Untouched native PDF saves copy source bytes so PDF metadata, interactive fields and signatures can survive unchanged.
- Use Electron's real crash journal and a renderer process launched with a temporary repository-local profile. The crash test terminates only the Electron process it started after checking that the expected edit reached disk.
- The 200-page release probe uses a 3-second first-canvas ceiling for its generated text fixture. It also reports sampled memory and frame intervals. The hub keyboard sample excludes the BODY traversal boundary from the element focus-visible assertion.
- The overnight changes added no production dependencies or visual assets.

- When the workspace drive filled, preserve test logs and the final unpacked build. The execution policy blocked recursive cleanup. Reclaimed space by removing only individually selected binaries from superseded builds and browser cache files from completed runs. The affected suite attempts are excluded from the clean release count.
