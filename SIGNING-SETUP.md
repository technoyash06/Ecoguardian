# EcoGuardian installer signing

The project is configured to build a signed Windows installer and a signed, notarized Mac DMG. The old local `.exe` and `.dmg` are unsigned; do not distribute them as signed releases.

## Windows installer

The current workflow expects a standard Authenticode certificate from a Windows-trusted certificate authority, exportable as a password-protected PFX. A self-signed certificate does not satisfy Smart App Control. Microsoft Artifact Signing is a separate managed signing flow and is not wired into this PFX-based workflow.

On the computer that holds the PFX, open PowerShell and copy its Base64 value to the clipboard. Change the example path to the actual PFX file:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\EcoGuardian-CodeSigning.pfx")) | Set-Clipboard
```

In the private `Ecoguardian` source repository, add these under **Settings → Secrets and variables → Actions → New repository secret**:

- `WIN_CSC_LINK`: Base64-encoded PFX contents
- `WIN_CSC_KEY_PASSWORD`: PFX password

Paste the certificate and password directly into GitHub’s secret form. Never paste them into chat or commit them. Start **Actions → Build signed Windows installer → Run workflow**. The artifact is named `EcoGuardian-Windows-1.8.1-x64-signed` and contains `EcoGuardian-Setup-1.8.1-x64.exe`.

A valid signature identifies the publisher, but SmartScreen reputation can take time to build; signing does not promise every warning will disappear immediately. Microsoft recommends a certificate from a trusted provider for Smart App Control. [Microsoft signing guidance](https://learn.microsoft.com/en-us/windows/apps/develop/smart-app-control/code-signing-for-smart-app-control)

## Mac app

Direct Mac distribution requires Apple Developer Program membership, a **Developer ID Application** certificate, and notarization credentials. The Apple account holder must create the certificate.

Export the Developer ID Application certificate from Keychain Access as a password-protected `.p12`. In Terminal, copy its one-line Base64 value to the clipboard:

```sh
base64 -i /path/to/DeveloperID.p12 | tr -d '\n' | pbcopy
```

Create an App Store Connect API key authorized for notarization. Copy the `.p8` file's Base64 value the same way:

```sh
base64 -i /path/to/AuthKey_XXXXX.p8 | tr -d '\n' | pbcopy
```

In the private source repository, add these **Actions secrets**:

- `MAC_CSC_LINK`: Base64-encoded `.p12`
- `MAC_CSC_KEY_PASSWORD`: `.p12` password
- `APPLE_API_KEY`: Base64-encoded `.p8` file contents
- `APPLE_API_KEY_ID`: App Store Connect API key ID
- `APPLE_API_ISSUER`: App Store Connect issuer ID

Paste values only into GitHub’s secret form, never into chat or commits. The workflow decodes the `.p8` to a temporary file on the runner, signs with Developer ID and Hardened Runtime, submits the app to Apple notarization, staples the ticket, and uploads `EcoGuardian-macOS-1.8.1-universal-signed` containing `EcoGuardian-macOS-1.8.1-universal.dmg`. See [Apple Developer ID certificates](https://developer.apple.com/help/account/certificates/create-developer-id-certificates) and [Apple notarization guidance](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution).

## Run and publish

1. Add the required secrets to the GitHub source repository. Do not add them as plain Actions variables.
2. Push these workflow and configuration changes to `technoyash06/Ecoguardian`.
3. Run **Build signed Windows installer** and **Build signed and notarized macOS DMG** from the repository Actions page. Each run uploads an artifact for 14 days.
4. Download both artifacts and publish the signed EXE and DMG as assets in the public downloads repository. Point the download page at those signed files only.

The workflows have not run yet. No signed installers exist until the signing credentials are added and both workflows succeed.
