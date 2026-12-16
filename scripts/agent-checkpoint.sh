#!/usr/bin/env bash
# Snapshot of uncommitted changes to tracked files before an agent edits a file (see AGENTS.md,
# "Snapshots before changes"). Stores it as refs/checkpoints/<time> without
# touching the working tree. At most one snapshot a minute. Keeps 7 days. Never blocks the agent.
cd "$(git rev-parse --show-toplevel 2>/dev/null)" 2>/dev/null || { echo '{}'; exit 0; }
name="refs/checkpoints/$(date -u +%Y%m%d-%H%M)"
if ! git show-ref --quiet "$name"; then
  ref=$(git stash create 2>/dev/null)
  [ -n "$ref" ] && git update-ref "$name" "$ref" 2>/dev/null
  # Keep 7 days of snapshots.
  old="refs/checkpoints/$(date -u -d '7 days ago' +%Y%m%d 2>/dev/null || date -u -v-7d +%Y%m%d)"
  git for-each-ref --format='%(refname)' refs/checkpoints | while read -r r; do
    [[ "$r" < "$old" ]] && git update-ref -d "$r" 2>/dev/null
  done
fi
echo '{}'
exit 0
