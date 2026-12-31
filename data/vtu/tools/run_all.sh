#!/bin/bash
# run_all.sh — sequential branch harvest + final polite recheck pass
cd /home/z/my-project/data/vtu/tools
for b in ise ece mech aiml firstyear25 cse; do
  echo "=== branch $b $(date -Iseconds) ==="
  python3 harvest_branch.py "$b" || echo "HARVEST FAILED: $b"
done
echo "=== final recheck pass $(date -Iseconds) ==="
python3 recheck_links.py
echo "=== done $(date -Iseconds) ==="
