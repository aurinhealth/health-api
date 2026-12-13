#!/usr/bin/env bash
# Snapshot of uncommitted changes before an agent edits a file (see AGENTS.md,
# "Snapshots before changes"). Stores it as refs/checkpoints/<time> without
# touching the working tree. At most one snapshot a minute. Never blocks the agent.
cd "$(git rev-parse --show-toplevel 2>/dev/null)" 2>/dev/null || { echo '{}'; exit 0; }
name="refs/checkpoints/$(date -u +%Y%m%d-%H%M)"
if ! git show-ref --quiet "$name"; then
  ref=$(git stash create 2>/dev/null)
  [ -n "$ref" ] && git update-ref "$name" "$ref" 2>/dev/null
fi
echo '{}'
exit 0
