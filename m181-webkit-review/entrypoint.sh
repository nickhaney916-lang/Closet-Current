#!/usr/bin/env bash
set -euo pipefail
[[ ${M181_ENGINE:-} = webkit && ${M181_WIDTH:-} =~ ^(320|390|430)$ && $(id -u) = 1000 && $(node -v) = v22.23.1 ]]
grep -Eq '^NoNewPrivs:[[:space:]]+1$' /proc/self/status
[[ $(tail -n +3 /proc/net/dev | cut -d: -f1 | tr -d ' ') = lo ]]
[[ ! -S /var/run/docker.sock ]]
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
console.log('M181_WEBKIT_LOOPBACK_OK');
JS
node scripts/build.mjs
(cd dist && find . -type f -print0 | sort -z | xargs -0 -r sha256sum) > /tmp/m181-dist.sha
[[ $(wc -l </tmp/m181-dist.sha) = 95 ]]
printf '%s  %s\n' 29c6589a9e97e1a017c8de9453ce03bec7042af1b392baa58614c89318709ccd /tmp/m181-dist.sha | sha256sum -c --status
node scripts/test-main181-zero-proposal-native-browser.mjs
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const width=Number(process.env.M181_WIDTH);
assert.ok([320,390,430].includes(width));
const bytes=readFileSync('benchmark/main181-zero-result-native/webkit/'+width+'/M181-NEGATIVE-NO-PIECE-RECOVERY.json');
const r=JSON.parse(bytes);
assert.equal(r.engine,'webkit');assert.equal(r.width,width);assert.equal(r.stage,'PASS');
assert.equal(r.originalSHA256,'cb909d7ad9c3940bfa4db0cc50b2ea7025faebe3dcec8fe80067f900760bba64');
assert.equal(r.noSilentSave,true);assert.equal(r.actualInstalledBrowser,true);
assert.equal(r.actualNormalAppDOMAndIDB,true);assert.equal(r.syntheticAuth,true);
assert.equal(r.genuineModelAccuracyTested,false);assert.equal(r.unapprovedOutboundRequests,0);
assert.equal(r.hostedRLS,false);assert.equal(r.familyAlpha,'HOLD');
console.log('M181_WEBKIT_RECEIPT_SHA256='+createHash('sha256').update(bytes).digest('hex'));
JS
