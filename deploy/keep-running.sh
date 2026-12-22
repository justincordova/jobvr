#!/bin/sh
# Runs a command and starts it again if it exits, until the container is stopped.
# Docker's own restart policies also start containers when Docker itself starts, so a
# machine that was shut down without stopping jobvr would bring it back next to the
# machine that took over. The app and Tailscale use `restart: "no"` and this instead.
stopping=
child=
trap 'stopping=1; [ -z "$child" ] || kill -TERM "$child" 2>/dev/null' TERM INT

while [ -z "$stopping" ]; do
  "$@" &
  child=$!
  # A signal ends `wait` early: wait again for the command's own shutdown
  while :; do
    wait "$child"
    code=$?
    kill -0 "$child" 2>/dev/null || break
  done
  [ -z "$stopping" ] || break
  echo "exited with code $code; starting again in 5 s" >&2
  sleep 5 &
  child=$!
  wait "$child"
done
