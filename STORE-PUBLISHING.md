# Free Windows Store release

The Windows Store can sign an MSIX/AppX app for users after it passes Store certification. The new individual developer account flow has no registration fee, but Microsoft verifies identity. The current setup installer is an EXE; this route creates a separate Store package and requires publishing EcoGuardian through Partner Center. [Microsoft account setup](https://learn.microsoft.com/en-us/windows/apps/publish/partner-center/open-a-developer-account?pivots=store-installer-msix) · [Store signing and package requirements](https://learn.microsoft.com/en-us/windows/apps/publish/get-started)

## Steps

1. Start at [storedeveloper.microsoft.com](https://storedeveloper.microsoft.com/), choose **Get started for free**, and create an **Individual developer** account. Complete Microsoft's identity verification privately.
2. In Partner Center, open **Apps and games → New product → MSIX or PWA app** and reserve the name **EcoGuardian**.
3. Open **Product identity** and copy the exact values for **Package/Identity/Name**, **Package/Identity/Publisher**, and **Publisher display name**.
4. In GitHub, open **Settings → Secrets and variables → Actions → Variables** and add:
   - `STORE_IDENTITY_NAME`
   - `STORE_PUBLISHER`
   - `STORE_PUBLISHER_DISPLAY_NAME`
   Also set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` as repository Actions variables if they are not already configured.
5. Open **Actions → Build free Windows Store package → Run workflow**. The workflow reads the version from `desktop-app/package.json` (currently 1.8.6) and uploads an artifact named `EcoGuardian-Windows-Store-<version>-x64`. Download its `.appx` package and submit that in Partner Center.
6. In **Properties**, provide a working public HTTPS privacy-policy URL. The policy should accurately explain personal data the app accesses, collects, or transmits; its purposes; how data is stored and secured; disclosures to service providers; and user controls and access/deletion options. Add a support website or email you control.
7. Finish the age-rating questionnaire, Store listing, screenshots, package upload, and certification. Microsoft signs the Store release after the submission passes and is published.

The AppX package is for Microsoft Store submission. Do not distribute the pre-publication package directly; Microsoft Store signs Store releases, while direct AppX downloads need your own signing certificate. The existing NSIS `.exe` still needs paid trusted code signing for direct public distribution.
