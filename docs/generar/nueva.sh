#!/bin/bash
# copia limpia para filmar
for p in $(pgrep -f "node server.js"); do tr '\0' '\n' < /proc/$p/environ | grep -q PORT=3200 && kill $p; done; sleep 1
P="psql -h /tmp -p 5544 -U postgres"; $P postgres -qc "drop database if exists demo"; $P postgres -qc "select pg_terminate_backend(pid) from pg_stat_activity where datname='vinilo3'" >/dev/null; $P postgres -qc "create database demo template vinilo3" && ./arr.sh
