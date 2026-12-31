#!/bin/sh
# Puts a backup in place on a machine with no data yet. Stop the app first.
#   scripts/restore.sh <backup folder> <data folder> [database file name]
set -eu
[ $# -ge 2 ] || { echo "Usage: $0 <backup folder> <data folder> [database file name]" >&2; exit 1; }
from=$1; to=$2
db=${3:-$(ls "$from/db" | sort | tail -n 1)}
[ -f "$from/db/$db" ] || { echo "No database backup in $from/db" >&2; exit 1; }
if [ -e "$to/fitness.db" ]; then
	echo "$to/fitness.db already exists. Move it (and its -wal and -shm files) away first." >&2
	exit 1
fi
umask 077
mkdir -p "$to/photos"
cp "$from/db/$db" "$to/fitness.db"
cp -R "$from/photos/." "$to/photos/"
echo "Restored $db to $to"
echo "Set DATABASE_PATH=$to/fitness.db and PHOTO_DIR=$to/photos, then start the app."
