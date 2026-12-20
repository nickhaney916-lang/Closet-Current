import {request} from 'node:https';

const servername = 'qualification.example.test';
const limit = 32 * 1024 * 1024;

// The host adapter owns the endpoint allowlist and binds precisely one
// disposable HTTPS service. This is not an arbitrary destination proxy.
export function createDisposableTransport({socketPath, ca, origin}) {
  if (typeof socketPath !== 'string' || !socketPath.startsWith('/') || !Buffer.isBuffer(ca) || origin !== 'http://127.0.0.1:3000')
    throw new Error('invalid disposable transport configuration');
  return (path, method, headers = {}, payload) => new Promise((resolve, reject) => {
    if (!['GET', 'POST', 'OPTIONS'].includes(method) ||
        typeof path !== 'string' || !/^\/(?!\/)[^\\\s#]*$/.test(path) ||
        (payload && (!Buffer.isBuffer(payload) || payload.length > limit))) {
      reject(new Error('invalid disposable request'));
      return;
    }
    const allowed = new Set(['access-control-request-method','access-control-request-headers','apikey','authorization','content-type','content-length']);
    if (!Object.keys(headers).every(k => allowed.has(k))) {
      reject(new Error('unapproved request header'));
      return;
    }
    const req = request({socketPath, servername, ca, rejectUnauthorized:true, method, path, agent:false,
      headers:{...headers, Host:servername, Origin:origin, Connection:'close'}}, res => {
      if (res.headers.location || (res.statusCode >= 300 && res.statusCode < 400)) {
        res.destroy(); reject(new Error('redirect refused')); return;
      }
      const chunks=[]; let size=0;
      res.on('data', b=>{size+=b.length; if(size>limit) req.destroy(new Error('response too large')); else chunks.push(b);});
      res.on('error', reject);
      res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(chunks),headers:res.headers}));
    });
    const timer=setTimeout(()=>req.destroy(new Error('transport timeout')),9000);
    req.on('close',()=>clearTimeout(timer));
    req.on('error',reject);
    req.end(payload??undefined);
  });
}
