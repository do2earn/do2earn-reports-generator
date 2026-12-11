# Do2Earn Reports Generator

A standalone, GitHub Pages-ready reporting tool for Do2Earn projects on the Steem blockchain.

## Products

- **Steem Games** — preserves the existing SG daily report generator and its live read-only API source.
- **Steem Platforms** — on-demand platform activity snapshots based on root posts and their original `json_metadata.app` attribution. Each Generate Report run calculates a rolling 24-hour UTC window and updates the latest `posts`, `authors`, `period_start`, `period_end`, and `updated_at` values in the single `steemplatforms` table. No full-history backfill or scheduled hourly scan is used.

## Steem Games data source

- API: `https://steemgames.do2earn.workers.dev/api/games`
- Only active games are included.
- Ranking and report calculations use the current SG API response.
- Existing report generation, language options, editor, preview, and manual publication flow are retained.

## Authentication and safety

- Access is restricted in the interface to `@do2earn`.
- Posting Key verification and Steem Keychain login use the shared authentication module copied into this repository.
- The report generator does not publish posts, vote, or broadcast blockchain transactions.
- The Posting Key is used only for authentication and is not stored.

## Deployment

The `.github/workflows/deploy-pages.yml` workflow deploys the repository root to GitHub Pages on pushes to `main`.

Enable GitHub Pages with **GitHub Actions** as the build and deployment source in repository settings.

## Database

The Steem Platforms data model uses the existing Cloudflare D1 database named `do2earn`, not a new database. The initial single-table schema is in `migrations/0001_create_steemplatforms.sql`. It defines one row per platform; JSON arrays are used for `pids`, `features`, `developers`, and `curators`, while `socials` is a JSON object. `community` is a nullable unique text value because a platform has at most one Steem community. `posts` and `authors` remain NULL until a successful report is generated. A failed report must not overwrite the previous successful snapshot. Apply the migration to the existing D1 database only after verifying the target database and checking whether the table already exists. Never commit Cloudflare API tokens or other secrets.
