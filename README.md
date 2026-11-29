# NotionButBetter Server

A serverless version of NotionButBetter for Vercel. Data lives in a private **Vercel Blob** store, people sign in with a username and password (JWT session), every project has its own password, and teammates join a running project by pasting an invitation link.

## How it works

| Piece | Implementation |
| --- | --- |
| Hosting | Static UI in `public/`, one catch-all function in `api/index.js` (routed by a rewrite in `vercel.json`) |
| Storage | Private Vercel Blob. Every blob is encrypted with AES-256-GCM (key derived from `APP_SECRET`) and bound to its pathname |
| Accounts | `POST /api/auth/register` and `/login`. Passwords are stored as `{ v, salt, hash }`: a random 16-byte salt per password plus scrypt, with the password first HMAC'd with a server-side pepper derived from `APP_SECRET`. The session is an HS256 JWT in an `HttpOnly`, `SameSite=Strict` cookie (7 days) |
| Project password | Creation and successful invitation acceptance verify the member's account for that project. Existing members confirm the password once through `/unlock`. Subsequent access requires a valid account session and verified membership, including after signing in on another device |
| Joining | The owner creates a link (`https://your-app/#/join/<code>`, valid 7 days, revocable). The guest signs in, opens the link and types the project password. The invitation and password are both required |
| Sync | Yjs updates are appended to an encrypted log (`projects/<id>/updates/`). Clients poll every 3 s (15 s in a hidden tab) a tiny `tip` blob and download only what is new. The log is compacted automatically |
| Safety nets | ETag-conditional writes, per-account and per-project lockout after 5 wrong passwords, same-origin check on writes, strict CSP |

## Deploy to Vercel

1. Push this repository to GitHub and import it in Vercel.
2. In the project, open **Storage** and create a **Blob** store with **private** access. Connect it to the project. This adds `BLOB_READ_WRITE_TOKEN`.
3. Add the environment variable `APP_SECRET` (32+ random characters):
   ```
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```
   Keep it: changing it makes existing data unreadable.
4. Optional: set `REGISTRATION_CODE` so only people who know it can create accounts.
5. Deploy.

## Local development

```
npm install
npm run build
npm run dev      # http://localhost:3000, data in ./.data (no Blob token needed)
npm test
```

`npm run dev` uses a development-only secret. Set `APP_SECRET` to override it.

## Limits to know about

- One update or attachment is limited to 3 MB (Vercel function bodies are capped at 4.5 MB). Importing a very large Notion export in one go can exceed this.
- Sync is polling, not WebSockets, so changes appear within a few seconds. Presence (who is online) is not shown.
- There is no password reset. A forgotten account or project password cannot be recovered.
- The server can decrypt project data (it holds `APP_SECRET`). This protects data at rest and in the blob store, not against whoever operates the deployment.
- Vercel Blob bills `list` and `put` as advanced operations. Polling reads only the `tip` blob, but every edit costs two writes.
- Member removal takes effect on the next request; an already-downloaded copy stays on that person's device.
- Desktop-only features (local file backup and restore, moving the project file, legacy import, P2P) are not part of this version.
