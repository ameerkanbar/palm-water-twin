# Tests

| Command | What it checks | Needs |
| --- | --- | --- |
| `npm run test:db` | 157 checks of every Row Level Security rule, role and database function, in a local Postgres with PostGIS (PGlite): visitors, owners, workers, admins, super admins and the daily job | Nothing |
| `npm run test:job` | The daily job's water need, alert rules and satellite maths | Python 3 |
| `npm run test:sat` | Counting palms and finding farm outlines in satellite images | Nothing |

None of them touch the live Supabase project: `test:db` runs every migration
in a fresh database in memory, with the sample zone in `db/sample-zone.sql`.
