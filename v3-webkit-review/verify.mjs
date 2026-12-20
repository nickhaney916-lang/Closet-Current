import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
const file=process.argv[2];
assert(statSync(file).size<16384);
const lines=readFileSync(file,'utf8').trimEnd().split('\n');
const results=lines.filter(l=>l.startsWith('A1812_V3_WEBKIT_320_RESULT '));
const digests=lines.filter(l=>l.startsWith('A1812_V3_WEBKIT_320_SHA256 '));
assert.equal(results.length,1);assert.equal(digests.length,1);
assert(!lines.some(l=>/A1812_V3_WEBKIT_320(?:_BOOT)?_HOLD/.test(l)));
const raw=results[0].slice('A1812_V3_WEBKIT_320_RESULT '.length);
const digest=createHash('sha256').update(raw).digest('hex');
assert.equal(digests[0],'A1812_V3_WEBKIT_320_SHA256 '+digest);
const r=JSON.parse(raw);
assert.match(r.backupSha256,/^[a-f0-9]{64}$/);
assert.deepEqual(r,{
 older:'c2b1ae41603d476358af39eba99008914fac8046',adopted:'4d6707271af689941169cb9baa9a6867eefdab5c',
 olderManifest:'ba3b98e9e44f38c3c848ec21c5f115ad5c4927d9c63e7ff6f108c6977c7af214',
 adoptedManifest:'29c6589a9e97e1a017c8de9453ce03bec7042af1b392baa58614c89318709ccd',
 engine:'webkit',width:320,backupVersion:3,backupSha256:r.backupSha256,
 originals:['cb909d7ad9c3940bfa4db0cc50b2ea7025faebe3dcec8fe80067f900760bba64','5be4cb0d7017987d8625caf53ac979f0c78245617dc5828aec5f77ae8f4ea8ef'],
 restoredItems:2,restoredOutfits:1,reopen:true,syntheticOwnerMatch:true,unexpected:0,dialogs:1,
 syntheticAuth:true,syntheticRecognition:true,cloudStub:true,serviceWorkers:false,sameProfileUpgrade:false,signedBackend:false,
 familyAlpha:'HOLD',cleanup:true
});
console.log(digest+' '+r.backupSha256);
