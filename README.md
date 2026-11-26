# EcoGuardian · Animal Rescue App

EcoGuardian is an installable animal rescue app for Windows and Android, built with Expo and React Native. The Windows build opens in its own desktop window. You do not need Node.js on the laptop or phone after installing a release build.

## What is in the app

- **Rescue map:** real OpenStreetMap streets with red rescue-report pins and an optional green marker for your current location. Search places such as Jibhi, Kullu; public report pins are rounded to an approximate area of about 1 km. Exact pins are accessible only to the reporter and active helpers. “I can help” records your response and opens Google Maps directions from your selected location (or Maps’ current location) to the report. Rescue reports move through **New report → Help on the way → Animal safe → Resolved**; the reporter and rescuers who joined can update the status, and shared changes appear live. EcoGuardian never tracks your location in the background.
- **Trusted local help:** directory of rescue groups, veterinary clinics, and wildlife responders for Noida and Delhi NCR, with category filters, search, tap-to-call, official source links, and Google Maps directions. Contact details are checked against each organisation’s own website; call ahead to confirm the current service area and capacity.
- **Explore your Mark:** create an animal sighting or rescue request with an optional photo, description, type of help, animal count, observed time, and a GPS pin you attach yourself.
- **EcoGuardian field guide:** safety prompts for keeping distance and contacting trained responders.
- **Wildlife tab:** choose between Yash’s online 1.8M-species explorer and the Wildlife Identifier page, with a direct-open fallback if an embedded page is unavailable. Both need an internet connection and are separate from rescue reports.
- **Wildlife Trail game:** the orange illustrated game world, habitat clean-up mini-game, wildlife-safety quiz, levels, and impact rewards.
- **Adoption and fostering:** sample animal cards are labelled as previews; connected rescue partners can publish real listings.
- **Impact profile:** friend requests, direct messages to any signed-in EcoGuardian account, one-to-one voice/video calls, block/report controls, inbox, delivered/read indicators, private file attachments up to 10 MB, rankings, earned badges, activity history, and About.
- **Groups and meetings:** create private groups by inviting EcoGuardian @handles, chat with the whole group, and start a voice or video meeting. The organizer is counted as the first acceptance; the EcoGuardian call becomes live when at least one more participant accepts. Organizers can end the call for everyone. Scheduled meetings have an agenda with date, time, duration, and either an EcoGuardian Meeting ID/password or an external Zoom link.
- **Notifications:** a live in-app inbox receives direct-message, group-message, group-invitation, and meeting updates while EcoGuardian is open. Messages and membership remain private to signed-in participants. The current build does not send operating-system push alerts while the app is closed.
- **Custom profile:** change your profile photo or design a personal avatar, then see it in the app header, messages, friends, and rankings. Photos are stored in a private bucket and shown to signed-in community members.
- **First-time profile setup:** enter a display name, optionally type your age, choose an age range, set your community city, and pick a daily goal. Typed age and preferences are private to your account.
- **AI Chatbot:** an Elfsight-powered chatbot section, available online. Chat messages are handled by Elfsight; avoid sharing personal details or an animal’s exact location.
- **Login and account creation** when a Supabase project is connected. A local preview is also available.

## Shared live data

Reports, restricted exact pins, friend requests, messages, meetings, notifications, and community rankings sync across devices through Supabase. Publicly shared rescue reports contain only rounded coordinates; exact coordinates are stored separately behind Supabase row-level security for the reporter and active helpers. Messages and friend requests are blocked in either direction after a block; blocked accounts cannot see each other's group messages. Account reports are saved privately in Supabase; the app does not yet include an in-app moderator queue. Live report photos and message attachments use private storage; message attachments can be opened by their two conversation participants. Delivered means Supabase saved the message to the recipient’s inbox; read appears when the recipient opens that conversation. One-to-one and group calls use peer-to-peer WebRTC signaling. Group mesh calls work best with small groups and a stable internet connection; they do not include Zoom’s recording, screen sharing, waiting room, or large-meeting relay service. Participants need EcoGuardian open to receive a live in-app meeting invitation; the app does not send push alerts while closed.

1. For a new Supabase project, run [`supabase/schema.sql`](supabase/schema.sql), then [`supabase/onboarding_migration.sql`](supabase/onboarding_migration.sql), [`supabase/report_lifecycle_migration.sql`](supabase/report_lifecycle_migration.sql), [`supabase/safety_privacy_migration.sql`](supabase/safety_privacy_migration.sql), [`supabase/calling_migration.sql`](supabase/calling_migration.sql), and [`supabase/groups_meetings_migration.sql`](supabase/groups_meetings_migration.sql), in that order. For an existing project, run any missing migrations after the current schema. The new migration creates private group chat, meeting agenda and accept/decline flow, meeting ID/password handling, WebRTC signaling, and the in-app notification inbox.
2. Copy `.env.example` to `.env` and set the project URL and public publishable key.
3. In Supabase, open **Authentication → URL Configuration** and add `kindred://auth/callback` to **Redirect URLs**. The Windows app uses this deep link to finish email confirmation; if it is missing, Supabase may fall back to a localhost Site URL.
4. Restart Expo. For a new desktop or Android release, rebuild after setting these values.

Until that setup is complete, local-preview actions stay on the current device. Example animal and rescue cards are marked as samples and have no live map coordinates.

## Installable builds

### Windows laptop

A distributed installer must be signed with a trusted Windows code-signing certificate. Configure the secrets in [`SIGNING-SETUP.md`](SIGNING-SETUP.md), then run **Actions → Build signed Windows installer**. Download the `EcoGuardian-Windows-1.8.1-x64-signed` artifact from the completed workflow; it contains `EcoGuardian-Setup-1.8.1-x64.exe`. Users do not need Node.js.

### Mac

No build tools are needed on the Mac that will run EcoGuardian. Use **Actions → Build signed and notarized macOS DMG** after adding the Apple credentials in [`SIGNING-SETUP.md`](SIGNING-SETUP.md). Download the signed DMG artifact, then drag EcoGuardian into **Applications**. See [`BUILD-MAC.md`](BUILD-MAC.md) for the Mac steps.

### Android phone

An Expo account is needed for the cloud APK build. Sign in or create an account, link the project once with `npx --yes eas-cli init`, then run:

```powershell
pnpm android:apk
```

Install the resulting APK on Android. The phone does not need Node.js. Android app updates can be installed over the previous version as long as the package name stays the same and the version code increases.

## Notes

- The map, place search, remote photographs, and AI Chatbot need an internet connection. Place searches are sent to Photon, and directions open Google Maps. Chatbot conversations are processed by Elfsight. Map and place-search attribution is shown in the app.
- Rescue photos are optional. Location permission is requested only when you choose to add a GPS pin or show your location on the map.
- This app does not diagnose injuries or replace local emergency services or trained wildlife responders.
- Fundraising cards are examples only and do not take payments.
