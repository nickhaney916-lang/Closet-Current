#!/usr/bin/env bash
set -euo pipefail
[[ $(id -u) -gt 0 && $(id -g) -gt 0 && $(node -v) = v22.23.1 ]]
[[ -S /run/closet-backend/qualification.sock && ! -S /var/run/docker.sock ]]
grep -Eq '^NoNewPrivs:[[:space:]]+1$' /proc/self/status
[[ $(tail -n +3 /proc/net/dev | cut -d: -f1 | tr -d ' ') = lo ]]
mkdir /tmp/m181
cp -R /opt/m181/. /tmp/m181/
cd /tmp/m181
node --input-type=module <<'JS'
import {createServer,get} from 'node:http';
import assert from 'node:assert/strict';
const srv=createServer((req,res)=>{assert.equal(req.url,'/probe');res.end('ok')});
await new Promise((resolve,reject)=>{srv.once('error',reject);srv.listen(0,'127.0.0.1',resolve)});
try {
 await new Promise((resolve,reject)=>get({host:'127.0.0.1',port:srv.address().port,path:'/probe',timeout:2000},res=>{
   let received='';res.on('data',x=>received+=x);res.once('end',()=>res.statusCode===200&&received==='ok'?resolve():reject(Error('probe response')));
 }).once('error',reject).once('timeout',function(){this.destroy(Error('probe timeout'))}));
} finally {await new Promise(resolve=>srv.close(resolve))}
// Exit successfully only on real TCP loopback.
JS
node scripts/build.mjs </dev/null >/dev/null
(cd dist && find . -type f -print0 | sort -z | xargs -0 -r sha256sum) > /tmp/m181-dist.sha
[[ $(wc -l </tmp/m181-dist.sha) = 95 ]]
printf '%s  %s\n' 29c6589a9e97e1a017c8de9453ce03bec7042af1b392baa58614c89318709ccd /tmp/m181-dist.sha | sha256sum -c --status
exec node runner.mjs
