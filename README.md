# Fieldboard

Fieldboard is a collaborative visual workspace for creative teams. It keeps the original React editor, dark canvas, Home board tiles, card formatting, drawings, connectors, nested boards and media tools. Vite builds the client. Supabase provides Auth, Postgres, Realtime and the private `board-files` bucket. Two Cloudflare Pages Functions handle owner-only Auth actions and anonymous presentation links.

## Run a fresh clone

1. Use Node.js 22.12 or later and run `npm ci` in the directory containing `package.json`.
2. Create a Supabase project. In **SQL Editor**, run **supabase/setup.sql** once in a new project. The script runs in a transaction and installs the tables, access policies, signup trigger, bucket, functions and Realtime publication entry. Existing unrelated tables are outside the setup. Use a dedicated project to avoid overlapping Storage policies.
3. Copy `.env.example` to `.env.local`. Fill in `VITE_SUPABASE_URL` and the **publishable** key or legacy **anon** key. Vite embeds these two public settings at build time. Keep server credentials out of every `VITE_` variable.
4. In Supabase **Authentication → Sign In / Providers**, enable email/password. Configure **URL Configuration** with your production Site URL and the permitted callback URLs for your local and production origins, including the app root and `?reset=1` recovery URL. With confirmation enabled, new users confirm their email before signing in. Use your team's SMTP provider for production delivery.
5. Run `npm run dev` and open the URL Vite prints. Register an email, username and password. Email is used for sign-in. The username appears on the board, in color-coded edits and in @mentions.
6. To make the first manager, copy that person's UUID from Supabase **Authentication → Users**. In SQL Editor run the statement below with that exact UUID. Open **Owner dashboard** from Home or visit `./?admin=1`. The URL alone grants no permissions.

```sql
update public.fb_profiles
set admin = true, state = 'active'
where id = 'REPLACE-WITH-YOUR-AUTH-USER-UUID';
```

New accounts start active with personal boards. The owner can require approval, create workspaces and assign users to Rogers Sportsnet Design or another workspace. Workspace boards and their descendants are accessible to assigned members. Individual editor invitations also grant access to descendants.

## Deploy from GitHub or GitLab

Extract the **contents** of the ZIP into your repository root. Commit the source, lockfile, SQL, Pages Functions and configuration. Connect the repository through **Cloudflare → Workers & Pages → Create → Pages → Connect to Git**.

| Pages setting | Value |
| --- | --- |
| Framework | React (Vite) |
| Root directory | Repository root, or the Fieldboard subfolder in a monorepo |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node version | 22.12+ or 24 LTS |
| Production branch | Your team's release branch |

Configure these variables in Cloudflare for each environment that should run the app. Use a separate Supabase project for previews that should have isolated data.

| Variable | Used by | Value |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Build and Pages Functions | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Build and Pages Functions | Publishable key or legacy anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Pages Functions secret binding only | Supabase server secret key or legacy service-role key |

The two public values must be available to both the build and the Functions runtime. Set the third as an **encrypted secret**. The owner Function validates the caller's Supabase access token and active administrator profile before using Auth Admin. The presentation Function validates the board's unguessable presentation token and signs only media paths belonging to that board. The browser bundle never needs a privileged key. Redeploy after changing build settings.

Open the Pages deployment URL and update the Supabase redirect allowlist to match your final domain. All app routes use relative URLs and query parameters. Home is `./`, the owner dashboard is `./?admin=1`, boards use `./?b=…` and presentations use `./?p=…`. External media embeds and Supabase network endpoints use their own origins.

### Run the complete Pages runtime locally

`npm run dev` serves the editor and direct Supabase features. For owner-created users, owner password resets and anonymous presentations, use Pages Functions as well. Create an ignored `.dev.vars` with the same three names above, including the **server** secret. Keep the public pair in `.env.local` for Vite. Run `npm run build` followed by `npx wrangler@4 pages dev ./dist`. Register the local Pages origin in Supabase. Teammates who only edit the frontend can use Vite with public configuration.

## Files, directories and backups

- **Cloud media.** Upload an image or video, drop files on the board, or choose **Storage → Upload media folder**. Nested imports retain directory order under `workspaces/<board UUID>/<relative folders>/<filename>`. A repeated filename gets a unique enclosing directory. Characters unsupported by the storage backend are encoded in that path component. The board keeps the original display filename. Folder-picker imports also record empty directories in the board document.
- **Access.** The bucket is private. Authenticated board members can read board assets and upload new ones. Each authenticated user also has an isolated `users/<auth UUID>/…` namespace available through the Storage client. A private board uses the same `workspaces/<board UUID>/…` scheme as a shared board, with access determined by its owner and grants. The SQL includes policies for both path schemes.
- **Originals and playback.** **Storage → Sync a folder** selects a local directory, including a Dropbox desktop sync folder. Each device grants its own permission. Large individual originals can stay local. Images then use a cloud preview and local-only videos require the matching folder for playback. **Upload media folder** explicitly sends the supported media files to cloud storage. Cloud media downloads and playback use authenticated requests or expiring URLs. Playback depends on the browser codec; Supabase project and bucket limits apply to cloud uploads.
- **Mirrors and cleanup.** The app retains local folder handles in IndexedDB, verifies duplicate mirror contents, and can clear managed local mirrors independently of hosted assets. The shared storage meter reports bytes in the bucket against the owner's warning budget. Removing the final reference starts the cleanup grace period. Open board activity drives automatic cleanup. A failed Storage removal can be retried. Before deleting a board with hosted assets, empty its repository from the owner dashboard.
- **Portable backup.** Use **Workspace backups** on Home for accessible boards and Home layout, or **Storage → Board backups** for one board and its descendants. Export ZIP, or export to a newly created directory in a chosen folder. Both contain `fieldboard.json` and referenced media. Grant read access to local originals when exporting. Missing originals stop the export. Folder export writes the manifest last. ZIP export/import is bounded at 400 MiB of uncompressed data; use folder export for larger collections.
- **Restore.** Sign in and select **Import ZIP** or **Import folder**. Restored boards have new private IDs. Child links, card positions, colors, captions, drawings and connector endpoints are preserved. Reselect workspaces or share recipients after restoring. Folder restores can play local-only originals from the selected backup folder. ZIP restores upload original media, subject to bucket limits. Interrupted imports keep a resume record in that browser. Retry with the same archive and account.
- **Offline.** The production build caches its application shell after a successful visit. Previously opened board documents and unsent edits are cached per account in browser storage. Edits made offline reconcile with the current Postgres revision after reconnection. Local playback requires an available file handle and browser permission. A cold sign-in, a new cloud upload, a cloud-only file that has never been mirrored, and cloud restore require network access. Use a local folder or ZIP for durable backups.
- **Browser support.** Directory handles require a supported browser and a secure context (HTTPS or localhost). Chrome and Edge desktop support the folder workflow. Other browsers can use hosted uploads and ZIP backups. Dropbox or another desktop sync client handles distribution of local files.

## How collaboration is stored

`fb_boards` stores each complete canvas as JSONB, including cards, note dimensions, column membership, drawing points, image markup, connectors, formatting and directory paths. A parent foreign key represents nested boards. The client subscribes to authorized Postgres changes, compares revisions on save and merges concurrent changes through the editor's existing merge logic. Per-user Home layout, section notes and theme live in `fb_profiles`. Workspace membership, per-board invitations, expiring cursor presence, mentions, file reservations and repository cleanup have separate tables. Stored media references are stable object keys. The app obtains a fresh signed URL when displaying a private file.

## Verify the export

Run `npm test` to exercise the SQL setup and RLS in an isolated Postgres-compatible runtime with fixtures for Supabase Auth and Storage. Run `npm run build` with the public environment settings to compile the complete editor. For a production acceptance check, use two test users and a private browser window. Share a board, upload a nested media folder, move a card in one session, open its presentation while signed out, then revoke the presentation link. Previously issued presentation media URLs expire within two minutes.

This source export contains the application and its bundled sample imagery. Production accounts, existing board records and private uploads live in the original service. Connecting a fresh Supabase project starts with an empty workspace; migrating existing Sites data requires a separate data export and identity mapping.

## Documentation

[Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control) · [Private media delivery](https://supabase.com/docs/guides/storage/serving/downloads) · [Cloudflare Pages Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/) · [React build settings](https://developers.cloudflare.com/pages/framework-guides/deploy-a-react-site/)
