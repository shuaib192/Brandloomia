# Backups & Restore

**Rule:** a backup that's stored on the VPS, or that has never been restored, doesn't count.

## What we back up

| Data | Method | Frequency | Kept |
|---|---|---|---|
| Postgres (everything) | `pg_dump` custom format, encrypted, uploaded off-server | Nightly 01:00 WAT | 14 daily, 8 weekly, 6 monthly |
| Postgres point-in-time | WAL archiving (e.g. WAL-G or pgBackRest) to object storage | Continuous | 7 days |
| Caddy certificates (`caddy_data`) | Tar of the volume, uploaded | Weekly | 4 |
| `.env` | Copy in the team password manager | On every change | — |
| Media files | Already in object storage; enable bucket versioning | — | 30 days of versions |
| Redis (job queue) | Not backed up. AOF persistence survives restarts; jobs are idempotent and Postgres is the source of truth | — | — |

Start with nightly `pg_dump` (simple, required for launch). Add WAL archiving before you have paying customers who'd be hurt by losing up to a day of orders — the PRD asks for point-in-time recovery.

## Where backups go

A **separate bucket** with **separate credentials** from the app's media bucket, ideally a different provider (e.g. media on R2, backups on Backblaze B2). The VPS key can **write** backups but not delete them (use bucket lifecycle rules for retention). Then a compromised server can't erase its own backups.

## Nightly dump script (outline)

```bash
#!/usr/bin/env bash
# /srv/brandloomia/scripts/backup.sh — run by cron as deploy
set -euo pipefail
STAMP=$(date -u +%Y-%m-%dT%H%M%SZ)
FILE=/tmp/brandloomia-$STAMP.dump

docker compose -f /srv/brandloomia/docker-compose.yml exec -T postgres \
  pg_dump -U "$POSTGRES_SUPERUSER" -d brandloomia -Fc > "$FILE"

# Encrypt (age or gpg) with a public key; the private key lives only in the password manager
age -r "$BACKUP_AGE_PUBLIC_KEY" -o "$FILE.age" "$FILE"

# Upload (rclone or aws-cli configured for the backup bucket)
rclone copy "$FILE.age" backups:brandloomia-backups/postgres/daily/

rm -f "$FILE" "$FILE.age"
curl -fsS "$BACKUP_HEARTBEAT_URL" > /dev/null   # tells the uptime monitor the backup ran
```

Cron: `0 1 * * * /srv/brandloomia/scripts/backup.sh >> /var/log/brandloomia-backup.log 2>&1`

The heartbeat URL (UptimeRobot/Better Stack "cron monitor") alerts you if a night's backup **doesn't** happen.

## Restore procedure

```bash
# 1. Download and decrypt
rclone copy backups:brandloomia-backups/postgres/daily/<file>.age /tmp/
age -d -i ~/backup-key.txt -o /tmp/restore.dump /tmp/<file>.age

# 2. Restore into a NEW database first (never straight over production)
docker compose exec -T postgres createdb -U "$POSTGRES_SUPERUSER" brandloomia_restore
docker compose exec -T postgres pg_restore -U "$POSTGRES_SUPERUSER" -d brandloomia_restore --no-owner < /tmp/restore.dump

# 3. Check it: row counts, latest order time, a known tenant's pages
# 4. Only then switch DATABASE_URL to it, or rename databases during a maintenance window
```

Roles and RLS policies are part of the dump's schema; re-create roles first if restoring onto a fresh server (the first migration's role SQL is in `packages/db`).

## Restore drill

**Monthly**, on a spare machine or a local Docker setup:
1. Restore the latest nightly dump.
2. Run the app against it; log in as a demo tenant; view an order.
3. Write the date and time taken in the table below.

| Date | Backup used | Time to restore | By | Notes |
|---|---|---|---|---|
| | | | | |
