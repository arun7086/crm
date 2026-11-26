#!/bin/sh
# Daily backup of the CRM database (run from cron on a VPS): 0 23 * * * /path/scripts-backup.sh
DATA_DIR=${DATA_DIR:-./data}
mkdir -p "$DATA_DIR/backups"
sqlite3 "$DATA_DIR/crm.db" ".backup '$DATA_DIR/backups/crm-$(date +%F).db'" 2>/dev/null || cp "$DATA_DIR/crm.db" "$DATA_DIR/backups/crm-$(date +%F).db"
find "$DATA_DIR/backups" -name 'crm-*.db' -mtime +30 -delete
