# Free Windows Store release

The Windows Store can sign an MSIX/AppX app for users after it passes Store certification. The new individual developer account flow has no registration fee, but Microsoft verifies identity. The current setup installer is an EXE; this route creates a separate Store package and requires publishing EcoGuardian through Partner Center. [Microsoft account setup](https://learn.microsoft.com/en-us/windows/apps/publish/partner-center/open-a-developer-account?pivots=store-installer-msix) · [Store signing and package requirements](https://learn.microsoft.com/en-us/windows/apps/publish/get-started)

## Steps

1. Start at [storedeveloper.microsoft.com](https://storedeveloper.microsoft.com/), choose **Get started for free**, and create an **Individual developer** account. Complete Microsoft's identity verification privately.
2. In Partner Center, open **Apps and games → New product → MSIX or PWA app** and reserve the name **EcoGuardian**.
3. Open **Product identity** and copy the exact values for **Package/Identity/Name**, **Package/Identity/Publisher**, and **Publisher display name**.
4. In the private GitHub source repo, open **Settings → Secrets and variables → Actions → Variables** and add:
   - `STORE_IDENTITY_NAME`
   - `STORE_PUBLISHER`
   - `STORE_PUBLISHER_DISPLAY_NAME`
5. Open **Actions → Build free Windows Store package → Run workflow**. Download `EcoGuardian-Windows-Store-1.8.1-x64` and submit its `.appx` package in Partner Center.
6. Finish the Store listing, age rating, privacy details, screenshots, and certification. Microsoft signs the package only after the submission passes and is published. The Store link can then replace the Windows download button.

The AppX package is for Microsoft Store submission. Do not distribute the pre-publication package directly; Microsoft Store signs Store releases, while direct AppX downloads need your own signing certificate. The existing NSIS `.exe` still needs paid trusted code signing for direct public distribution.
