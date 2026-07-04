# Backend: SQL Server → PostgreSQL Migration

Branch: `backend-postgres-migration`
Goal: switch backend from SQL Server to Postgres (for free hosting/testing on Neon), no functional regressions.

## Tasks

- [x] 1. Update `prisma/schema.prisma`: provider `sqlserver` → `postgresql`; `@db.VarChar(Max)` (lines 146, 199, 201) → `@db.Text`
- [ ] 2. Update `.env` `DATABASE_URL` to Postgres connection-string format (Neon)
- [x] 3. Rewrite raw SQL in `services/inventory-forecast.service.ts`:
  - `SELECT TOP` → `LIMIT` (lines 107, 132)
  - `[Order]` → `"Order"` bracket→double-quote (lines 37, 117, 139)
  - `DATEDIFF(DAY, ..., GETDATE())` → `EXTRACT(DAY FROM NOW() - ...)` (line 138)
  - Quote all other unquoted table/column identifiers to match Prisma's case-sensitive Postgres names
  - Bug fix (pre-existing, not Postgres-specific): all 3 queries referenced `oia.createdAt`, but `OrderItemAllocation` has no `createdAt` column. Replaced with `o."createdAt"` (the parent Order's timestamp) throughout.
- [x] 4. Add `mode: 'insensitive'` to case-sensitive `contains` filters:
  - `controllers/invoices.controller.ts:146`
  - `controllers/search.controller.ts:13`
  - `controllers/search.controller.ts:18`
  - `services/notification.service.ts:341`
  - `services/notification.service.ts:383`
- [ ] 5. Create free Neon Postgres project, get connection string
- [x] 6. Run `npx prisma migrate dev` against Neon DB to generate fresh migration history
- [ ] 7. Verify app boots and core flows work against Postgres (run test suite + manual smoke test)
- [ ] 8. Note (no code change): unique-field case-variant duplicates (username, sku, invoiceNumber, etc.) are no longer blocked by DB collation under Postgres — decide if this needs handling later

## Log

- Branch `backend-postgres-migration` created from `main`.
- Task 1 done: schema.prisma provider set to postgresql, 3x @db.VarChar(Max) -> @db.Text.
- Task 2 partial: .env DATABASE_URL format switched to postgresql:// placeholder. Needs real Neon credentials from task 5 to finish.
- Task 3 done: rewrote all 3 raw SQL queries in inventory-forecast.service.ts for Postgres syntax + quoted identifiers; fixed pre-existing oia.createdAt bug (column doesn't exist) by using o.createdAt instead.
- Task 4 done: added mode: 'insensitive' to all 5 identified contains filters.
- Task 5 done: user created Neon Postgres project.
- Task 2 done: .env DATABASE_URL updated with real Neon connection string.
- Task 6 done: ran npx prisma migrate dev --name init_postgres against Neon, migration 20260704151606_init_postgres applied successfully, Prisma Client regenerated.
