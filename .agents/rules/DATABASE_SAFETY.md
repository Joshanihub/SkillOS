# Database Safety Rules

## 🚨 CRITICAL: Production Database Protection

This project uses a **PRODUCTION DATABASE** on Neon. All database operations must be performed with extreme caution to prevent data loss.

---

## ❌ NEVER Run These Commands in Production

### Destructive Commands - ABSOLUTELY FORBIDDEN
```bash
# NEVER EVER run these - they DELETE ALL DATA
npx prisma migrate reset
npx prisma migrate dev  # when it asks to reset - SAY NO!
npx prisma db push      # with data loss warnings - STOP immediately
```

### Why These Are Dangerous
- `prisma migrate reset`: Drops the entire database and recreates it from scratch - **ALL DATA LOST**
- `prisma migrate dev` with reset: When Prisma detects migration conflicts, it offers to reset - **accepting this deletes everything**
- `prisma db push` with warnings: If schema changes would lose data, Prisma warns but will proceed if you confirm

---

## ✅ Safe Production Commands ONLY

### Safe Migration Commands
```bash
# Deploy migrations to production - SAFE
npx prisma migrate deploy

# Check migration status - SAFE (read-only)
npx prisma migrate status

# Pull schema from database - SAFE (read-only)
npx prisma db pull

# Generate Prisma Client - SAFE (local only)
npx prisma generate
```

### Safe Schema Inspection
```bash
# Introspect current database state - SAFE (read-only)
npx prisma db pull

# Validate schema against database - SAFE (read-only)
npx prisma validate

# Open Prisma Studio to view data - SAFE (unless you edit data)
npx prisma studio
```

---

## 🛠️ Handling Failed Migrations Safely

### When a Migration Fails

If a migration is marked as failed in the database:

```bash
# Step 1: Mark the failed migration as rolled back
npx prisma migrate resolve --rolled-back <migration_name>

# Step 2: Create a new migration to fix the issue
npx prisma migrate dev --create-only --name fix_<issue_name>

# Step 3: Review the generated SQL carefully

# Step 4: Apply the migration
npx prisma migrate deploy
```

### If Prisma Asks to Reset

**RESPONSE**: ❌ **NO - DECLINE IMMEDIATELY**

```
? Do you want to continue? All data will be lost.
› (y/N)
```

**YOU MUST ANSWER: N (No)**

Then follow the safe migration resolution steps above.

---

## 📋 Safe Development Workflow

### Creating New Migrations

```bash
# Step 1: Make schema changes in schema.prisma

# Step 2: Create migration (but don't apply yet)
npx prisma migrate dev --create-only --name descriptive_name

# Step 3: Review the generated SQL in prisma/migrations/

# Step 4: If SQL looks correct, apply to local dev database first
npx prisma migrate dev

# Step 5: Test thoroughly in development

# Step 6: Commit migration files to git

# Step 7: Deploy to production
npx prisma migrate deploy
```

### Testing Schema Changes Locally

```bash
# Use a separate development database
# Never test on production!

# In .env.local or .env.development
DATABASE_URL="postgresql://localhost:5432/skillos_dev"

# Then run migrations safely on dev database
npx prisma migrate dev
```

---

## 🔒 Production Database Checklist

Before running ANY database command in production:

- [ ] Is this command in the "Safe Commands" list above?
- [ ] Have I tested this on a development database first?
- [ ] Do I have a recent backup of production data?
- [ ] Do I know how to rollback if something goes wrong?
- [ ] Am I 100% certain this won't delete data?

**If you answered NO to any question, STOP and ask for help.**

---

## 💾 Backup and Recovery

### Neon Point-in-Time Recovery (PITR)

Neon provides automatic backups with instant restore:

- **Free Plan**: 6-hour history window
- **Launch Plan**: Up to 7-day history window
- **Scale Plan**: Up to 30-day history window

### How to Recover from Data Loss

1. **Go to Neon Console**: https://console.neon.tech
2. **Select your project and production branch**
3. **Navigate to**: Postgres database → Backup & Restore
4. **Click**: "Restore from history"
5. **Use Time Travel Assist**: Test queries at different timestamps to find data
6. **Choose restore point**: Select timestamp BEFORE data loss
7. **Execute restore**: Neon creates backup of current state and restores data

### Manual Backups (Additional Safety)

```bash
# Export database schema
pg_dump $DATABASE_URL --schema-only > schema_backup.sql

# Export full database
pg_dump $DATABASE_URL > full_backup.sql

# Store backups securely off-server
```

---

## 🚫 What Happened (Historical Record)

### The Data Loss Incident

**Date**: Production database reset occurred when attempting to fix a failed migration.

**What Went Wrong**:
1. Migration `20260924_add_anthropic_skill_sync` was marked as failed
2. Command `npx prisma migrate dev --create-only` detected the conflict
3. Prisma asked: "Do you want to continue? All data will be lost."
4. Reset was accepted (should have been declined)
5. Entire database was dropped and recreated from scratch
6. **All user data, subscriptions, skills, workflows, and connectors were lost**

**Correct Response Should Have Been**:
```bash
# Decline the reset
❌ Answer: N (No)

# Then resolve properly
✅ npx prisma migrate resolve --rolled-back 20260924_add_anthropic_skill_sync
✅ npx prisma migrate dev --create-only --name fix_anthropic_skill_sync
✅ Review SQL carefully
✅ npx prisma migrate deploy
```

**Recovery Action**: Used Neon's point-in-time restore to recover data from before the incident.

---

## 📚 Additional Resources

- [Neon Backup & Restore Documentation](https://neon.com/docs/guides/backup-restore)
- [Prisma Production Best Practices](https://www.prisma.io/docs/guides/deployment/production)
- [Safe Database Migration Strategies](https://www.prisma.io/docs/guides/migrate/production-troubleshooting)

---

## 🎯 Summary: Golden Rule

**WHEN IN DOUBT, DON'T RUN IT.**

If a command could potentially affect production data, ALWAYS:
1. Test on development database first
2. Create manual backup
3. Review all SQL changes
4. Have rollback plan ready
5. Only proceed when 100% confident

**Remember**: Data recovery is possible with Neon, but prevention is always better than restoration.
