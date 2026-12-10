# Do2Earn Reports Generator

A standalone, GitHub Pages-ready reporting tool for Do2Earn projects on the Steem blockchain.

## Products

- **Steem Games** — preserves the existing SG daily report generator and its live read-only API source.
- **Steem Platforms** — platform activity reports based on root posts and their `json_metadata.app` attribution. Historical indexing from Steem block 1 is planned as a resumable backfill; hourly incremental synchronization follows completion.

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

The Steem Platforms data model will use the existing Cloudflare D1 database named `do2earn`, not a new database. D1 migrations and the hourly historical/indexing workflow will be added after the database migration path and credentials are configured. Never commit Cloudflare API tokens or other secrets.
