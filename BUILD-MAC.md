# Build and install EcoGuardian 1.8.1 on macOS

No Node.js or pnpm is needed on the Mac that will run the installed app. For a distributable signed build, first add the Apple signing and notarization Actions secrets described in [`SIGNING-SETUP.md`](SIGNING-SETUP.md), then:

1. Push the signing workflow to the private `Ecoguardian` GitHub repository.
2. Open **Actions → Build signed and notarized macOS DMG → Run workflow**.
3. When the run succeeds, download `EcoGuardian-macOS-1.8.1-universal-signed` from the run's Artifacts section.
4. Open the `.dmg` and drag EcoGuardian into **Applications**.

If the app should connect to Supabase, set the repository Actions variables `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` under **Settings → Secrets and variables → Actions → Variables** before building. Without those values, the app uses local-only mode. Never add a Supabase service-role key.

The existing local Mac artifact is unsigned and unnotarized. It is not the signed download. Apple signing credentials and a successful workflow are required first.
