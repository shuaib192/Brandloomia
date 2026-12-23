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

## Setting it up

1. On your own computer: `age-keygen -o backup-key.txt`. Keep that file in the password manager, never on the server. Put its public key in `.env` as `BACKUP_AGE_PUBLIC_KEY`.
2. On the server, as `deploy`: `rclone config` to add the backup bucket as `backups`, and set `BACKUP_REMOTE`.
3. Run `/srv/brandloomia/scripts/backup.sh` once and check the file arrived.
4. `crontab -e`, using the server's clock (usually UTC, so midnight is 01:00 WAT):
   `0 0 * * * /srv/brandloomia/scripts/backup.sh >> /home/deploy/backup.log 2>&1`

`BACKUP_HEARTBEAT_URL` (UptimeRobot/Better Stack "cron monitor") alerts you if a night's backup **doesn't** happen.

## Restore procedure

`scripts/restore.sh <file.dump.age> <key file>` restores into a **new** database, never over the live one, and prints its name. Check it (row counts, a known tenant's pages) before switching to it by renaming databases in a maintenance window. Delete the key file from the server afterwards.

CI makes and restores a backup on every pull request.

## Restore drill

**Monthly**, on a spare machine or a local Docker setup:
1. Restore the latest nightly dump.
2. Run the app against it; log in as a demo tenant; view an order.
3. Write the date and time taken in the table below.

| Date | Backup used | Time to restore | By | Notes |
|---|---|---|---|---|
| | | | | |
