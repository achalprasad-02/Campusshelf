#!/bin/bash
# dev-up.sh — ensure the CampusShelf dev server responds on port 3000.
# The sandbox reaps background processes between tool-call sessions, so every
# automated check calls this first. Safe to run repeatedly.
cd /home/z/my-project
code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 4 http://localhost:3000/ || true)
if [ "$code" != "200" ]; then
  setsid bash -c 'cd /home/z/my-project && exec bun run dev >> dev.log 2>&1' < /dev/null > /dev/null 2>&1 &
  for i in $(seq 1 30); do
    sleep 2
    code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 4 http://localhost:3000/ || true)
    [ "$code" = "200" ] && break
  done
fi
echo "dev server: $code"
