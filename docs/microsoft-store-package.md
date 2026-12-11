# Docly Microsoft Store package

The Windows SDK MakeAppx tool packages the x64 Electron release as an MSIX. The package declares the PDF file association and the full-trust capability required by the packaged desktop app.

The packaging script compiles and bundles Docly’s Windows speech helper with the installed .NET Framework compiler. The Store runtime uses this helper for Read Aloud. To use local AI in the Store build, start Ollama independently. Docly connects to the running service over loopback.

## Build a candidate

Build the x64 Electron directory with `npm run dist:dir`. Run the packaging script from the repository root with a fresh output directory. For local schema and payload checks, use the local testing identity.

```powershell
pwsh -File tools/build-store-package.ps1 -UnpackedDirectory dist/win-unpacked -OutputDirectory dist/store-local -LocalTest
```

For a Store candidate, reserve the app name in Partner Center and copy the four values into the flags below. Use the app's exact reserved display name in `-DisplayName`.

```powershell
pwsh -File tools/build-store-package.ps1 -UnpackedDirectory dist/win-unpacked -OutputDirectory dist/store-candidate `
  -IdentityName '<Package/Identity/Name>' -Publisher '<Package/Identity/Publisher>' `
  -PublisherDisplayName '<Publisher display name>' -DisplayName '<Reserved app name>'
```

Microsoft checks the package identity against the reservation and signs the package for Store distribution. The local-test identity is for development validation. [Microsoft Store package readiness checklist](https://learn.microsoft.com/en-us/windows/apps/publish/store-readiness-checklist)

## Validate

1. Unpack the MSIX with `MakeAppx.exe unpack /p <package.msix> /d <inspection-directory>` and inspect the identity and PDF association in the extracted manifest.
2. Run `node tests/regression-rel-04.js <inspection-directory>/resources/app.asar` and `node tests/regression-rel-07.js <inspection-directory>/resources/app.asar`.
3. In an elevated PowerShell in an active Windows session, run the Windows App Certification Kit against the package. Review the report and verify install, launch, opening a PDF from Explorer, and uninstall on a clean Windows test device. Use a locally trusted test signature if the device requires one for installation. [Windows App Certification Kit command line](https://learn.microsoft.com/en-us/windows/uwp/debug-test-perf/windows-app-certification-kit) [MSIX signing and testing](https://learn.microsoft.com/windows/msix/package/sign-msix-package-guide)

```powershell
$kit = "${env:ProgramFiles(x86)}\Windows Kits\10\App Certification Kit\appcert.exe"
& $kit test -appxpackagepath '<absolute package path>' -reportoutputpath '<absolute report XML path>'
```

Partner Center runs official certification when the package is submitted. The Store listing also needs a privacy policy URL and a completed age-rating questionnaire. [Microsoft Store package readiness checklist](https://learn.microsoft.com/en-us/windows/apps/publish/store-readiness-checklist)

Review required and optional test results individually. The Desktop Bridge blocked-executables check is informational and commonly reports process APIs and strings in Electron’s runtime. A reported reference should be checked against the actual packaged runtime behavior. [Desktop Bridge certification checks](https://learn.microsoft.com/en-us/windows/uwp/debug-test-perf/windows-desktop-bridge-app-tests)
