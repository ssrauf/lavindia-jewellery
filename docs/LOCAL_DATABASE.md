# Local and production D1 setup

The Worker never creates tables, reads schema files, or seeds data during a public request. `db/migrations/0001_init.sql` and `db/seed.sql` remain repository inputs only; they are not copied into `dist` or deployed as public/private assets. Apply database changes explicitly with Wrangler instead.

## Local disposable database

Run the migration against the local D1 instance used by Pages dev:

```bash
npx wrangler d1 execute bhavana-db --local --file db/migrations/0001_init.sql
```

For the optional customer identity benefits (saved address and server-synced
wishlist codes), apply the idempotent follow-up migration to the disposable
local database as well:

```bash
npx wrangler d1 execute bhavana-db --local --file db/migrations/0002_customer_profile.sql
```

This task does not apply the migration to a remote or production database.
Review and run any remote migration separately, only after verifying the
intended Wrangler account and database binding.

For a disposable development catalogue only, seed that local database explicitly:

```bash
npx wrangler d1 execute bhavana-db --local --file db/seed.sql
```

Then build and run Pages dev as usual:

```bash
npm run build
npx wrangler pages dev dist --d1 DB=bhavana-db
```

If the local database needs a clean reset, remove the local D1 state using the Wrangler version’s documented local reset procedure and rerun the migration. Do not use a public HTTP request as setup.

## Remote/production database

Apply the schema explicitly to the configured remote database:

```bash
npx wrangler d1 execute bhavana-db --remote --file db/migrations/0001_init.sql
```

Do **not** run `db/seed.sql` against an existing production database. In particular, there is no production seed fallback and no request-time seed path. Review and apply any future production data import as a separate, deliberate operational change (prefer an idempotent migration or the authenticated admin import flow after a backup).

Before a remote migration, verify the Wrangler account, database name, and `wrangler.toml` binding. Afterward, check the migration result with a narrow, read-only query through Wrangler; never paste credentials or database contents into a public endpoint.

## Owner access

The schema creates the `admins` table. On an authenticated admin login attempt, `src/server/routes/admin.ts` retains the small `ensureOwner` step that inserts `ADMIN_EMAIL` as an owner if it is absent. It does not create the schema or seed catalogue data. Set `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, and the session secret through the deployment’s secret/configuration mechanism before enabling admin access.

## P1/P2 boundary

P1 establishes explicit schema setup, static Pages routing, and safe empty/unavailable-D1 behavior. P2 should add a reviewed repeatable migration/import workflow, backups and restore drills, and deployment checks that verify the intended remote database before applying changes.

Private policy drafts also require `db/migrations/0003_page_drafts.sql`. Apply each migration in numerical order on a new database. For existing stores, back up first and apply only outstanding migrations; never reapply the demo seed. These two optional schema additions do not copy existing guest addresses or orders.
