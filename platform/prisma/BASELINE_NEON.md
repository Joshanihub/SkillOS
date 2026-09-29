# Existing Neon database baseline

## Why this exists

The original Neon database predated Prisma migration history. Prisma correctly
returned `P3005` because the database had existing tables but no
`_prisma_migrations` table. On 2026-09-24, the schema was compared against the
current Prisma data model before any write occurred. The only difference was
`FounderKnowledgeItem`.

`20260923_baseline_existing_neon` is therefore an immutable SQL snapshot of the
pre-existing database. It was recorded as applied with `prisma migrate resolve`
and must **not** be run against the populated database: it contains `CREATE
TABLE` statements for tables that already exist.

`20260924_add_founder_knowledge_feed` was then applied normally and creates the
founder knowledge table, its indexes, and its owner foreign key.

## Normal deployment from now on

Run this only from `C:\Dev\SkillOS Labs Inc\platform`:

```powershell
.\node_modules\.bin\prisma.ps1 migrate deploy
```

Use the PowerShell launcher rather than a root-level `npx prisma` command. The
platform owns the Prisma dependency and its `.env` file. This avoids installing
an unrelated Prisma release at the repository root.

## Do not re-baseline

Do not run `migrate resolve --applied 20260923_baseline_existing_neon` again.
It has already been recorded in the live database. If a different, pre-existing
database needs migration history, first generate a database-specific baseline
and compare the live schema with `prisma migrate diff` before writing anything.
