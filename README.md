# BlocksWiki

BlocksWiki is a community-maintained beauty guide. Browse products by brand or category, check the source of a product fact, and share personal experiences separately. A single product can be referenced by several Wiki pages.

The [Japan and Korea edition](docs/beauty-jpkr.md) features 100 products and 10 themed guides. Each entry links to an official product page. It uses a separate SQLite database and leaves the [multi-region catalogue](docs/beauty-catalog.md) intact. Food and travel are paused.

## Features

- **Blocks** — atomic content units (text / image / link). Create, edit, and delete your own blocks.
- **Channels** — curated collections of blocks. Connect any block into a channel; reorder the channel's contents.
- **Connections graph** — blocks and channels are linked through typed edges, forming a personal knowledge graph.
- **Home feed** — three tabs on the home page (`?tab=`): **Latest** (site-wide newest blocks), **Following** (activity from people/channels you follow, chronological), and **For You** (ranked by graph affinity + recency + engagement). Infinite scroll with a manual fallback.
- **Reactions** — like and save any block; your liked/saved lists live on your profile.
- **Profiles** — avatar + bio, editable at `/settings`; avatars appear in the feed, header, comments, and profile pages.
- **Topics** — flat tags on blocks and channels, a trending-topics bar, and a paginated stream per tag at `/tag/<slug>`.
- **Wiki entries** — admin-curated pages that hold *objective* content. Blocks can be promoted to `objective`, which takes them out of every feed and locks editing to admins and designated maintainers. See [`docs/wiki-canonical-plan.md`](./docs/wiki-canonical-plan.md).
- **Opinion slots** — a Wiki page can embed a live, ranked slot of *subjective* opinions drawn from a tag or channel: the highest-ranked one is expanded, the rest collapse behind a click. Every opinion is labelled, attributed, and links back to its source block.
- **Backlinks** — link to a Wiki entry from any block body (`📘 Wiki` in the editor toolbar) and the entry grows a "referenced by N" section.
- **Social layer** — follow users and channels, comment on blocks, direct messages, reporting/moderation, receive notifications.
- **Wiki pages** — versioned pages with admin, maintainer and open editing modes.
- **Search & Explore** — keyword search across blocks and a public-channel discovery view.
- **Auth** — email/username + password via Strapi users-permissions (JWT stored in an http-only cookie; the frontend never sees the token).

## Tech Stack

| Layer        | Technology                                              |
|--------------|---------------------------------------------------------|
| Backend      | [Strapi](https://strapi.io/) v5.68 (Node.js, SQLite)    |
| Frontend     | [Next.js](https://nextjs.org/) 16.2 (React 19, Tailwind)|
| Language     | TypeScript (strict)                                     |
| Auth         | Strapi users-permissions (JWT, http-only cookie)        |
| PWA          | Web manifest + standalone display + share target        |
| Deploy (ref) | Docker (Strapi) on a VM + Vercel (Next.js)              |

## Project Structure

```
blockswiki/
├── api/          # Strapi v5 backend (the live application backend)
│   ├── src/      # content-types, controllers, bootstrap seed/permissions
│   └── .tmp/     # SQLite DB + uploads (gitignored, created at runtime)
├── web/          # Next.js 16 frontend (the live application frontend)
│   ├── app/      # App Router pages (channel, block, explore, ...)
│   └── components/
├── backend/      # early prototype (not the live backend; kept for reference)
├── frontend/     # early prototype (not the live frontend; kept for reference)
├── deploy/       # deployment helpers
├── scripts/      # setup scripts (e.g. Oracle VM bootstrap)
├── docker-compose.yml  # production Strapi service definition
└── .env.example  # backend environment template
```

`api/` and `web/` are the real application. `backend/` and `frontend/` are earlier prototypes and are **not** kept in sync with the running app.

## Prerequisites

- **Node.js** 18 LTS or newer (20+ recommended).
- **npm**.
- For production: Docker, a Linux VM (or any host), and a Vercel account (or any static/SSR host).

> **Apple Silicon note:** native modules (`sharp`, `@next/swc`, `@tailwindcss/oxide`, `lightningcss`, …) must match your CPU architecture. If `web/` or `api/` was installed under Rosetta/x64, reinstall with an arm64 Node:
> ```bash
> rm -rf node_modules && npm install --include=optional
> ```

## Local Development

### 1. Backend (Strapi) — `http://localhost:1338`

```bash
cd api
cp -n .env.example .env
# Fill the secrets in .env (any random strings are fine for local dev):
#   openssl rand -base64 16   # run once per variable
npm ci
# Optional on an empty database, before starting the API
npm run seed:beauty
npm run develop
```

The admin panel is at <http://localhost:1338/admin>. On first boot, `bootstrap` idempotently:
- creates the users-permissions roles/actions the app needs,
- promotes the usernames listed in `BLOCKWIKI_ADMINS` (no default: unset means nobody is promoted) to admin,
- creates indexes and backfills connection counters.

You can register a normal account from the frontend, or log in with the promoted admin account.

### 2. Frontend (Next.js) — `http://localhost:3000` (or `3001` if 3000 is taken)

```bash
cd web
# tell the frontend where Strapi lives:
echo 'STRAPI_URL=http://localhost:1338' > .env.local
npm install
npm run dev
```

Open <http://localhost:3001> (Next auto-increments the port if 3000 is busy).

## Environment Variables

Backend (`.env`, copied from `.env.example`):

| Variable             | Purpose                                                      |
|----------------------|--------------------------------------------------------------|
| `APP_KEYS`           | Strapi app keys (comma-separated random strings)             |
| `API_TOKEN_SALT`     | API token salt                                              |
| `ADMIN_JWT_SECRET`   | Admin JWT secret                                            |
| `JWT_SECRET`         | End-user JWT secret                                         |
| `TRANSFER_TOKEN_SALT` | Transfer token salt                                       |
| `ENCRYPTION_KEY`     | Data encryption key                                         |
| `DATABASE_CLIENT`    | `sqlite` (default)                                          |
| `DATABASE_FILENAME`  | `".tmp/beauty.db"`                                            |
| `CORS_ORIGINS`       | Comma-separated frontend origin(s), e.g. `https://blockswiki.yourdomain.com` |
| `BLOCKWIKI_ADMINS`   | Comma-separated usernames promoted to admin on boot (no default; set it explicitly) |

Frontend (`.env.local`):

| Variable      | Purpose                          |
|---------------|----------------------------------|
| `STRAPI_URL`  | Backend base URL, e.g. `http://localhost:1338` |

## Production Deployment

The reference setup runs the Strapi backend on a small VM (Oracle Free Tier used in testing) behind Docker + nginx with TLS, and deploys the Next.js frontend to Vercel. See [`DEPLOY.md`](./DEPLOY.md) for the full runbook (VM provisioning, `docker compose up -d --build`, nginx/Let's Encrypt, Vercel project settings, and the `scripts/setup-oracle-vm.sh` helper that generates real secrets).

High-level steps:

1. **Backend** — on the VM: `cp -n .env.example .env`, run `scripts/setup-oracle-vm.sh` (generates secrets + nginx config), then `docker compose up -d --build`. The compose file binds Strapi to `127.0.0.1:1338`; nginx terminates TLS and proxies `/` → `1338`.
2. **Frontend** — deploy `web/` to Vercel. Set the `STRAPI_URL` environment variable to your backend's public URL and `CORS_ORIGINS` on the backend to your Vercel domain.
3. **Go public** — in the GitHub repo Settings, set the repository to **Public**.

## Scripts

| Command            | Location | Description                          |
|--------------------|----------|--------------------------------------|
| `npm run develop`  | `api/`   | Start Strapi in dev mode             |
| `npm run build`    | `api/`   | Build Strapi for production          |
| `npm run dev`      | `web/`   | Start Next.js dev server             |
| `npm run build`    | `web/`   | Build Next.js for production         |
| `docker compose up -d --build` | repo root | Build & run the production Strapi container |

## License

BlocksWiki is licensed under the **Creative Commons Attribution-NonCommercial 4.0 International (CC BY-NC 4.0)** license.

- You may **share** and **adapt** the material for **non-commercial** purposes only, provided appropriate credit is given.
- For the full legal text, see the [LICENSE](./LICENSE) file.

Copyright © 2026 gamesushi.

---

*BlocksWiki is a rebrand of the earlier "LifeWiki" project.*
