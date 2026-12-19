// Review-only disposable Linux runner qualification; no Closet Current application traffic.
import {readFile} from 'node:fs/promises';
import {networkInterfaces} from 'node:os';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

let stage = 'PROBE_START';
const hold = () => { throw new Error('Runner qualification condition not proven'); };
export function verifyKernel(browserStatus, rendererStatuses) {
  const field = (s, k) => {
    const matches = s.split('\n').filter(line => line.startsWith(k + ':'));
    if (matches.length !== 1) hold();
    const value = matches[0].slice(k.length + 1).trim();
    if (!/^\d+(?:\s+\d+)*$/.test(value)) hold();
    return value.split(/\s+/).map(Number);
  };
  const one = (s, k) => {
    const values = field(s, k);
    if (values.length !== 1 || !Number.isSafeInteger(values[0])) hold();
    return values[0];
  };
  const parentFilters = one(browserStatus, 'Seccomp_filters');
  const parentDepth = field(browserStatus, 'NSpid').length;
  if (!rendererStatuses.length) hold();
  for (const status of rendererStatuses) {
    if (one(status, 'NoNewPrivs') !== 1 ||
        one(status, 'Seccomp') !== 2 ||
        one(status, 'Seccomp_filters') <= parentFilters ||
        field(status, 'NSpid').length <= parentDepth) hold();
  }
}

export function verifyFlags(args) {
  if (!Array.isArray(args) || args.some(a => typeof a !== 'string')) hold();
  const disallowed = new Set(['--no-sandbox', '--disable-seccomp-filter-sandbox',
    '--disable-namespace-sandbox', '--disable-setuid-sandbox', '--single-process',
    '--no-zygote', '--in-process-gpu']);
  if (args.some(arg => disallowed.has(arg.split('=', 1)[0]))) hold();
}

// Classify only bounded Chromium launch stderr in Playwright's browser-log
// envelope. This is a diagnostic label, never a qualification bypass.
export function classifyChromiumStart(message) {
  const unknown = 'CHROMIUM_START_UNKNOWN';
  if (typeof message !== 'string' || message.length > 32768) return unknown;
  const lines = message.split(/\r?\n/);
  if (lines.length > 256) return unknown;
  const callLog = lines.findIndex(line => line.trim() === 'Call log:');
  const startup = callLog < 0 ? lines : lines.slice(0, callLog);
  const header = startup.findIndex(line => line.trim() === 'Browser logs:');
  const reasons = new Set();
  // Playwright 1.56.1 replaces known Chromium sandbox startup logs with its
  // own fixed banner. Accept the anchored banner plus its fixed title block,
  // but do not infer why the sandbox could not initialize.
  if (startup.some((line, i) =>
    line.trim() === 'Chromium sandboxing failed!' &&
    /^={16,64}$/.test(startup[i + 1]?.trim() ?? '') &&
    startup[i + 2]?.trim() === 'To avoid the sandboxing issue, do either of the following:'))
    reasons.add('CHROMIUM_START_SANDBOX_REFUSAL');
  for (const line of header < 0 ? [] : startup.slice(header + 1)) {
    if (line.length > 4096) continue;
    const stderr = /^\[pid=[1-9]\d{0,9}\]\[err\] (.+)$/.exec(line)?.[1];
    if (!stderr) continue;
    if (/^(?:[^:\r\n]{1,1024}\/)?chrome-headless-shell: error while loading shared libraries: [A-Za-z0-9_.+-]{1,180}: cannot open shared object file: No such file or directory$/.test(stderr))
      reasons.add('CHROMIUM_START_MISSING_LIBRARY');
    if (/^\[[^\]\r\n]{1,180}FATAL[^\]\r\n]{0,100}:(?:content\/browser\/zygote_host\/)?zygote_host_impl_linux\.cc:\d{1,4}\] No usable sandbox!(?: |$)/.test(stderr))
      reasons.add('CHROMIUM_START_SANDBOX_REFUSAL');
  }
  return reasons.size === 1 ? reasons.values().next().value : unknown;
}

function verifyIsolation() {
  stage = 'NODE_OR_USER';
  if (process.platform !== 'linux' || !process.getuid?.() ||
      process.version !== 'v22.23.1') hold();
  stage = 'NETWORK_SCOPE';
  const ifaces = Object.values(networkInterfaces()).flat().filter(Boolean);
  if (!ifaces.length || ifaces.some(entry => !entry.internal)) hold();
}

async function simplePage(browser, url) {
  const page = await browser.newPage();
  const result = await page.goto(url, {timeout: 5000});
  assert.equal(result?.status(), 200);
  assert.equal(await page.locator('main').textContent({timeout: 5000}), 'runner qualification');
  return page;
}

async function qualify() {
  if (process.argv.length !== 3 || process.argv[2] !== '--qualification-only') hold();
  verifyIsolation();
  stage = 'PLAYWRIGHT_LOAD';
  const {chromium} = await import('playwright');
  stage = 'LOOPBACK_BIND';
  const server = createServer((_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<!doctype html><main>runner qualification</main>');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  let cr, reachedEnd = false;
  try {
    const u = 'http://127.0.0.1:' + server.address().port;
    stage = 'CHROMIUM_START';
    try {
      cr = await chromium.launch({headless:true,chromiumSandbox:true,
        args:['--disable-dev-shm-usage'],timeout:10000});
    } catch (error) {
      stage = classifyChromiumStart(error instanceof Error ? error.message : null);
      throw error;
    }
    stage = 'CHROMIUM_VERSION';
    if (cr.version() !== '141.0.7390.37') hold();
    stage = 'CHROMIUM_LOOPBACK';
    await simplePage(cr, u);
    stage = 'CHROMIUM_CDP';
    const cdp = await cr.newBrowserCDPSession();
    stage = 'CHROMIUM_FLAGS';
    verifyFlags((await cdp.send('Browser.getBrowserCommandLine')).arguments);
    stage = 'CHROMIUM_PROCESS_INVENTORY';
    const {processInfo} = await cdp.send('SystemInfo.getProcessInfo');
    const parent = processInfo.filter(x => x.type === 'browser');
    // Chrome's browser-level CDP API reports process type as a string.
    const renderers = processInfo.filter(x => x.type === 'renderer');
    if (parent.length !== 1 || renderers.length === 0 || renderers.length > 16) hold();
    const status = x => {
      if (!Number.isSafeInteger(x.id) || x.id < 2) hold();
      return readFile('/proc/' + x.id + '/status', 'utf8');
    };
    stage = 'CHROMIUM_KERNEL_EVIDENCE';
    verifyKernel(await status(parent[0]), await Promise.all(renderers.map(status)));
    verifyIsolation();
    reachedEnd = true;
  } finally {
    if (reachedEnd) stage = 'CLEANUP';
    const closed = await Promise.allSettled([cr?.close()]);
    await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
    if (closed.some(result => result.status !== 'fulfilled')) hold();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await qualify();
    console.log(JSON.stringify({qualificationOnly:true, appTestsRun:0,
      chromium:'141.0.7390.37', chromiumSandboxEvidence:true, scope:'chromium-only',
      loopbackOnly:true}));
  } catch {
    console.error('QUALIFY_STAGE=' + stage);
    process.exitCode = 78;
  }
}
