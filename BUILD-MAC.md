# Build and install EcoGuardian 1.8.1 on macOS

A free unsigned Mac build is available through GitHub Actions. The Mac that runs EcoGuardian does not need Node.js or pnpm.

1. Open the private `Ecoguardian` source repository and select **Actions → Build unsigned macOS DMG → Run workflow**.
2. When the run succeeds, download `EcoGuardian-macOS-1.8.1-universal-unsigned` from its Artifacts section.
3. On the Mac, open the DMG and drag EcoGuardian into **Applications**.
4. If macOS blocks opening it, first try opening the app once, then go to **System Settings → Privacy & Security → Open Anyway**. Only approve it if you trust where the app came from; Apple warns unsigned or unnotarized apps cannot be verified as malware-free.

This DMG is unsigned and not notarized. It can show a security warning and is not equivalent to the paid Developer ID signed Mac build. [Apple’s instructions](https://support.apple.com/en-us/102445)

To connect the build to Supabase, set the repository Actions variables `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Without them, the app uses local-only mode. Never add a Supabase service-role key.
