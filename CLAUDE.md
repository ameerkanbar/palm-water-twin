@AGENTS.md

## Project rules (Tatweer Hackathon 2026)

- All code is written during the hackathon, in this repository. Commit small steps often with clear messages.
- Everything submitted is in English: README, UI text and docs. Arabic is an extra language in the app, never the only one.
- The repository is public and open source. Never commit keys or secrets; they go in `.env.local`, Vercel and GitHub secrets.
- Every user-facing string lives in `src/i18n/en.ts`, `src/i18n/ar.ts` and `src/i18n/ur.ts`. Check pages at `/en`, `/ar` and `/ur` (both right to left).
