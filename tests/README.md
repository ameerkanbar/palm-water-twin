# Tests

| Command | What it checks | Needs |
| --- | --- | --- |
| `npm run test:db` | 121 checks of every Row Level Security rule, role and database function, in a local Postgres with PostGIS (PGlite) | Nothing |
| `npm run test:api` | 108 scenarios against the real Supabase project, through the same API as the app: visitors, owners, workers, admins, super admins and the daily job | `.env.local` and `.env.test.local` |
| `npm run test:job` | The daily job's water need, alert rules and satellite maths | Python 3 |

`.env.test.local` holds the email and password of six test accounts
(`TEST_OWNER_A_…`, `TEST_OWNER_B_…`, `TEST_WORKER_…`, `TEST_ADMIN_…` (super
admin), `TEST_REVIEWER_…` (admin) and `TEST_JOB_…`). It is ignored by git and must never be committed.

`test:api` uses whichever sample plots are free (it needs 8) and the zone code `TST`. It
withdraws and revokes its own requests and removes its documents. The rows it
leaves (old requests, a test reading) can be removed with the clean-up SQL in
the comments at the end of `scenarios.mjs`.
