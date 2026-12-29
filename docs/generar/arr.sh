#!/bin/bash
curl -s --noproxy 127.0.0.1 -o /dev/null http://127.0.0.1:3200/ || { cd /home/claude/vinilo; ANTHROPIC_API_URL=http://127.0.0.1:3999/v1 ANTHROPIC_API_KEY=demo CONFIG_SECRET=demodemodemodemodemodemodemodemo DATABASE_URL=postgres://postgres@127.0.0.1:5544/demo PORT=3200 setsid nohup node server.js >/tmp/srv_demo.log 2>&1 & sleep 7; }
