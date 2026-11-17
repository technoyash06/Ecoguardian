# Build and install EcoGuardian 1.8.1 on macOS

No Node.js or pnpm installation is needed on the Mac that will run EcoGuardian. Build the universal Mac disk image with GitHub Actions instead:

1. Open the private `Ecoguardian` repository on GitHub and select **Actions**.
2. Choose **Build macOS DMG**, then select **Run workflow**.
3. When the run finishes, open it and download the `EcoGuardian-macOS-1.8.1-universal` artifact.
4. On the Mac, open the downloaded `.dmg` and drag EcoGuardian into **Applications**.

If the build should connect to Supabase, add the repository Actions variables `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in **Settings → Secrets and variables → Actions → Variables** before running it. Without those values, the app uses local-only mode. Never add a Supabase service-role key.

The DMG is not signed or notarized, so macOS may ask the user to approve it in Privacy & Security.
