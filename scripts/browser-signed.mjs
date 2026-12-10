// Windows/WSL browser regression: isolated PostgreSQL schema, local gnodev and no real mail or wallet extension.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { buildApp } from '../dist/apps/api/src/app.js';
import { config } from '../dist/apps/api/src/config.js';
import { migrate, store } from '../dist/apps/api/src/db.js';
import { RpcChain } from '../dist/apps/api/src/chain.js';
import { prepareCursor, syncOnce } from '../dist/apps/api/src/sync.js';

const { chromium } = createRequire(import.meta.url)(process.env.PACTORA_PLAYWRIGHT);
const run = promisify(execFile);
const root = resolve('.');
const controller = `${root.replace(/^C:/i, '/mnt/c').replaceAll('\\', '/')}/scripts/test-chain.sh`;
const wsl = ['-d', 'Ubuntu-24.04', '-u', 'root', '--', 'bash', controller];
const baseURL = 'http://127.0.0.1:5180';
const serverURL = 'http://127.0.0.1:3002';
const chainPort = '36663';
const rpcUrl = `http://127.0.0.1:${chainPort}`;
const realm = 'gno.land/r/dev/pactora';
const registrationRecovery = process.argv.includes('--registration-recovery');
const password = randomUUID();
const profile = { name: 'Browser QA buyer', country: 'GB', businessType: 'Wholesale', currency: 'GBP', timezone: 'Europe/London' };
const body = { currency: 'GBP', dueDate: '2026-12-30', lines: [{ sku: 'CARTON-14', description: 'Packing carton', unit: 'each', quantity: '5000', unitPriceMinor: '260' }] };
const evidencePng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAASSURBVBhXYzAMv/ofGTMQFAAAwNkcUVbxi1IAAAAASUVORK5CYII=', 'base64');
let stage = 'local test setup';
let paused = false;
let ticks = 0;

async function until(probe, label, tries = 90) {
  for (let i = 0; i < tries; i++) {
    try { if (await probe()) return; } catch { /* not ready */ }
    await delay(225);
  }
  throw new Error(label);
}

// The frozen API allows 180 requests per minute per address. Record arrivals and
// pace the run below that ceiling the way a person using both workspaces would.
const arrivals = [];
async function budget(limit = 115) {
  for (;;) {
    const now = Date.now();
    while (arrivals.length && now - arrivals[0] >= 60_000) arrivals.shift();
    if (arrivals.length < limit) return;
    await delay(1_000);
  }
}

async function call(context, method, route, data, expected = 200) {
  await budget();
  const r = await context.request.fetch(`/api/v1${route}`, { method, data, headers: { origin: baseURL } });
  assert.equal(r.status(), expected, `${method} ${route.split('?')[0]}`);
  return r.ok() ? (await r.json()).data : undefined;
}

async function scan(page, name) {
  await page.addScriptTag({ path: process.env.PACTORA_AXE });
  const result = await page.evaluate(async () => ({
    fits: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    rules: (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] })).violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) })),
  }));
  assert.equal(result.fits, true, `${name}: page overflow`);
  assert.deepEqual(result.rules, [], name);
  await mkdir('screens', { recursive: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `screens/${name}.png`, fullPage: true, mask: [page.locator('[data-invitation-link]')], maskColor: '#e4e7ec' });
}

async function scanWidths(page, name) {
  const previous = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await scan(page, `${name}-mobile`);
  await page.setViewportSize({ width: 1440, height: 900 });
  await scan(page, `${name}-desktop`);
  await page.setViewportSize(previous);
}

async function openOrderSection(page, id) {
  const section = page.locator(`details#${id}`);
  const header = section.locator(':scope > summary');
  await header.waitFor();
  if (await section.getAttribute('open') === null) await header.click();
  return section;
}

async function main() {
  const scratch = await mkdtemp(join(process.env.LOCALAPPDATA, 'Temp', 'opencode', 'pactora-web-'));
  const schema = `web_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname), 'The browser harness uses a local database only');
  const admin = store(url.href).pool;
  await admin.query(`CREATE SCHEMA ${schema}`);
  url.searchParams.set('options', `-c search_path=${schema}`);
  const c = config({ NODE_ENV: 'test', APP_ORIGIN: baseURL, DATABASE_URL: url.href, AUTH_SECRET: randomUUID(),
    DOCUMENT_SECRET: randomUUID(), LOCAL_DOCUMENT_DIR: scratch, GNO_CHAIN_ID: 'dev', GNO_RPC_URL: rpcUrl,
    GNO_REALM_PATH: realm, GNO_START_HEIGHT: '1', INTENT_TTL_SECONDS: registrationRecovery ? '35' : '300' });
  const { pool, db } = store(c.DATABASE_URL);
  const rpc = new RpcChain(c);
  let home, node, vite, api, browser, timer, running;
  try {
    await migrate(pool);
    await prepareCursor(db, c);
    const { stdout } = await run('wsl.exe', [...wsl, 'init'], { timeout: 35_000 });
    home = stdout.trim().split(/\r?\n/)[0];
    assert.match(home, /\/tests\/gnokey\./);
    const wallets = {};
    for (const role of ['buyer', 'supplier', 'receiver']) {
      wallets[role] = stdout.split(/\r?\n/).find(line => line.includes(`. ${role} (`))?.match(/addr:\s*(g1[a-z0-9]{38})/)?.[1];
      assert.ok(wallets[role]);
    }
    node = spawn('wsl.exe', [...wsl, 'serve', home, chainPort], { stdio: 'ignore' });
    await until(async () => (await rpc.tip()) > 0, 'Fixture chain did not start');
    const messages = [];
    async function listenApi() {
      api = await buildApp({ config: c, pool, db, mail: async (mail) => { messages.push(mail); } });
      api.addHook('onRequest', (_request, _reply, done) => { arrivals.push(Date.now()); done(); });
      await api.listen({ host: '127.0.0.1', port: 3002 });
    }
    await listenApi();
    const env = { ...process.env, VITE_API_PROXY: serverURL };
    for (const name of ['DATABASE_URL', 'AUTH_SECRET', 'DOCUMENT_SECRET', 'SMTP_URL', 'MAIL_FROM']) delete env[name];
    vite = spawn(process.execPath, [join(root, 'apps', 'web', 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--host', '127.0.0.1', '--port', '5180', '--strictPort'],
      { cwd: join(root, 'apps', 'web'), env, stdio: ['ignore', 'pipe', 'pipe'] });
    let viteLog = '';
    for (const stream of [vite.stdout, vite.stderr]) stream.on('data', (bytes) => { viteLog = (viteLog + bytes).slice(-1600); });
    await until(async () => (await fetch(`${serverURL}/healthz`)).ok, 'Local API is unhealthy');
    await until(async () => (await fetch(`${baseURL}/`)).ok, 'Local Vite server did not start').catch((error) => { console.error(viteLog); throw error; });
    await until(async () => (await fetch(`${baseURL}/api/v1/me`)).status === 401, 'Local frontend proxy did not start');
    timer = setInterval(() => {
      if (paused || running) return;
      running = syncOnce(db, c, rpc).then(() => ticks++).catch(() => {}).finally(() => { running = null; });
    }, 500);

    browser = await chromium.launch({ executablePath: process.env.PACTORA_CHROMIUM });
    async function account(role, extension = true) {
      const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
      if (extension) {
        await context.exposeFunction('qaSendLocal', async (tx) => {
          assert.deepEqual(tx.networkInfo, { chainId: 'dev', rpcUrl });
          assert.equal(tx.messages.length, 1);
          const { type, value } = tx.messages[0];
          const signer = registrationRecovery && role === 'buyer' && value.caller === wallets.receiver ? 'receiver' : role;
          assert.deepEqual([type, value.caller, value.send, value.pkg_path, value.func], ['/vm.m_call', wallets[signer], '', realm, 'Apply']);
          assert.equal(value.args.length, 9);
          const encoded = Buffer.from(JSON.stringify(value.args)).toString('base64url');
          const { stdout } = await run('wsl.exe', [...wsl, 'sign', home, chainPort, signer, encoded], { timeout: 25_000 });
          const hash = stdout.match(/TX HASH:\s*([\w+/=]+)/)?.[1];
          assert.ok(hash);
          return hash;
        });
        await context.addInitScript(({ address, rpcUrl }) => {
          window.qaWallet = { address, mode: 'approve', chainId: 'dev', coins: '10000000000ugnot' };
          const ok = (type, data) => ({ code: 0, status: 'success', type, data });
          const fail = (code, type) => ({ code, status: 'failure', type });
          window.adena = {
            AddEstablish: async () => ok('CONNECTION_SUCCESS', {}),
            GetAccount: async () => window.qaWallet.mode === 'disconnected' ? fail(1000, 'NOT_CONNECTED')
              : ok('GET_ACCOUNT', { address: window.qaWallet.address, chainId: window.qaWallet.chainId, coins: window.qaWallet.coins }),
            GetNetwork: async () => ok('GET_NETWORK', { chainId: window.qaWallet.chainId, rpcUrl }),
            DoContract: async (tx) => {
              if (window.qaWallet.mode === 'reject') return fail(4000, 'TRANSACTION_REJECTED');
              const hash = await window.qaSendLocal(tx);
              return window.qaWallet.mode === 'lost-callback' ? fail(4001, 'NETWORK_TIMEOUT') : ok('TRANSACTION_SUCCESS', { hash });
            }
          };
        }, { address: wallets[role], rpcUrl });
      }
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      const email = `${role}-${schema.slice(4, 12)}@pactora.test`;
      await call(context, 'POST', '/auth/sign-up/email', { email, name: `Browser QA ${role}`, password });
      await until(() => messages.some((m) => m.to === email && m.subject.startsWith('Verify')), 'No verification for fixture');
      const verified = messages.find((m) => m.to === email && m.subject.startsWith('Verify'));
      assert.ok((await context.request.get(verified.text.slice(verified.text.indexOf('http')), { maxRedirects: 0 })).status() < 400);
      await call(context, 'POST', '/auth/sign-in/email', { email, password });
      return { context, page, email, role };
    }

    async function review(page, action) {
      await budget();
      await page.getByRole('button', { name: action, exact: true }).click();
      await page.waitForURL('**/app/signing/*');
      await page.getByRole('heading', { name: 'Wire arguments' }).waitFor();
      const id = new URL(page.url()).pathname.split('/').at(-1);
      const intent = await call(page.context(), 'GET', `/signing-intents/${id}`);
      assert.equal(intent.status, 'AWAITING_SIGNATURE');
      for (const [index, key] of ['op', 'kind', 'org', 'target', 'ref', 'revision', 'digest', 'option', 'deadline'].entries()) {
        const row = page.locator('dt').filter({ hasText: new RegExp(`^${index + 1}${key}$`) }).locator('..');
        assert.equal(await row.locator('dd').textContent(), JSON.stringify(intent.signing.args[index]));
      }
      return intent;
    }

    const openWallet = (page) => page.getByRole('button', { name: 'Open Adena to sign' }).click();
    const confirmed = async (page) => {
      await budget();
      await page.getByText('Confirmed on the network', { exact: true }).waitFor({ timeout: 25_000 });
    };

    stage = 'buyer wallet checks and link';
    await budget();
    const buyer = await account('buyer');
    const org = await call(buyer.context, 'POST', '/organizations', { profile, mode: 'buyer' }, 201);
    await buyer.page.goto('/app/settings');
    await buyer.page.getByRole('button', { name: 'Connect Adena', exact: true }).click();
    const proof = await review(buyer.page, 'Review wallet link');
    assert.equal(proof.signing.args[1], 'link');
    if (!registrationRecovery) await scan(buyer.page, 'signing-review-mobile');
    for (const [patch, text] of registrationRecovery ? [] : [
      [{ mode: 'disconnected' }, 'Connect Pactora to Adena first.'],
      [{ mode: 'approve', chainId: 'onyx-1' }, 'Switch Adena to dev'],
      [{ chainId: 'dev', coins: '' }, 'This wallet has no GNOT'],
      [{ coins: '10000000000ugnot', mode: 'reject' }, 'You declined the signature']
    ]) {
      await buyer.page.evaluate((patch) => Object.assign(window.qaWallet, patch), patch);
      await openWallet(buyer.page);
      await buyer.page.getByText(text, { exact: false }).waitFor();
      assert.equal((await call(buyer.context, 'GET', '/me')).wallets.length, 0);
    }
    await buyer.page.evaluate(() => { window.qaWallet.mode = 'approve'; });
    await openWallet(buyer.page);
    await confirmed(buyer.page);
    assert.equal((await call(buyer.context, 'GET', '/me')).wallets[0].active, true);
    await buyer.page.getByRole('link', { name: 'Back to Settings' }).click();

    stage = 'register buyer and scoped supplier';
    await budget();
    await review(buyer.page, 'Review registration');
    assert.equal((await call(buyer.context, 'GET', `/organizations/${org.id}`)).chain_revision, 0);
    await buyer.page.getByText('Not registered', { exact: true }).waitFor();
    await openWallet(buyer.page);
    await confirmed(buyer.page);

    if (registrationRecovery) {
      stage = 'link a second wallet without unlinking the confirmed owner';
      const otherName = 'Browser QA alternate buyer';
      const other = await call(buyer.context, 'POST', '/organizations', { profile: { ...profile, name: otherName }, mode: 'buyer' }, 201);
      const settings = async () => {
        await buyer.page.evaluate(orgId => localStorage.setItem('pactora:active-org', orgId), other.id);
        await buyer.page.goto('/app/settings');
        return buyer.page.locator('section').filter({ has: buyer.page.getByRole('heading', { name: 'Signing setup', exact: true }) });
      };
      const setup = await settings();
      await setup.getByText(otherName, { exact: true }).waitFor();
      const chooseAdena = (address) => buyer.page.evaluate(address => { window.qaWallet.address = address; }, address);
      await chooseAdena(wallets.receiver);
      await buyer.page.getByRole('button', { name: 'Connect Adena', exact: true }).click();
      await review(buyer.page, 'Review wallet link');
      await openWallet(buyer.page);
      await confirmed(buyer.page);
      await buyer.page.getByRole('link', { name: 'Back to Settings' }).click();

      stage = 'wrong browser wallet cannot reserve registration';
      const register = setup.getByRole('button', { name: 'Review registration', exact: true });
      await register.waitFor();
      assert.ok(await register.isDisabled());
      await setup.getByLabel('Signing wallet').selectOption(wallets.buyer);
      await register.click();
      await setup.getByText(`In Adena, select the wallet ending in ${wallets.buyer.slice(-8)}`, { exact: false }).waitFor();
      const requests = () => call(buyer.context, 'GET', '/signing-intents?limit=100');
      assert.equal((await requests()).filter(row => row.preview.organizationId === other.id).length, 0);

      stage = 'retired registration holds its reservation until verified expiration';
      await chooseAdena(wallets.buyer);
      const retired = await review(buyer.page, 'Review registration');
      await buyer.page.getByRole('button', { name: 'Retire unsigned request' }).click();
      await buyer.page.getByRole('button', { name: 'Confirm retirement' }).click();
      await buyer.page.getByText('Retired · waiting for expiry', { exact: true }).waitFor();
      assert.equal(await buyer.page.getByRole('button', { name: 'Open Adena to sign' }).count(), 0);
      const reservation = await buyer.context.request.post(`/api/v1/organizations/${other.id}/signing-intents`, {
        data: { kind: 'register', wallet: wallets.receiver }, headers: { origin: baseURL, 'idempotency-key': randomUUID() }
      });
      assert.equal(reservation.status(), 409);
      assert.equal((await reservation.json()).error.code, 'ALREADY_REGISTERED');
      await buyer.page.getByRole('link', { name: 'Back to Settings' }).click();
      await setup.getByText('Retired registration is still reserved', { exact: true }).waitFor();
      assert.equal(await register.count(), 0);
      await scanWidths(buyer.page, 'retired-registration-settings');
      await buyer.page.goto('/app/signing');
      const history = buyer.page.getByRole('link', { name: new RegExp(otherName) });
      await history.getByText('Retired · waiting for expiry', { exact: true }).waitFor();
      await buyer.page.getByRole('link', { name: 'Back to Settings' }).click();
      await register.waitFor({ timeout: 55_000 });
      assert.equal((await call(buyer.context, 'GET', `/signing-intents/${retired.id}`)).status, 'EXPIRED');
      assert.ok(await register.isDisabled());

      stage = 'choose the new wallet after expiry; confirmed ownership still blocks unlink';
      await chooseAdena(wallets.receiver);
      await setup.getByLabel('Signing wallet').selectOption(wallets.receiver);
      const replacement = await review(buyer.page, 'Review registration');
      assert.equal(replacement.preview.organizationId, other.id);
      assert.equal(replacement.signing.signer, wallets.receiver);
      await openWallet(buyer.page);
      await confirmed(buyer.page);
      await buyer.page.getByRole('link', { name: 'Back to Settings' }).click();
      await setup.getByText('Setup complete', { exact: true }).waitFor();
      await buyer.page.getByRole('button', { name: `Unlink wallet ${wallets.buyer}` }).click();
      await buyer.page.getByRole('button', { name: 'Confirm unlink', exact: true }).click();
      await buyer.page.getByText('Retiring a request doesn’t remove confirmed authority', { exact: false }).waitFor();
      const me = await call(buyer.context, 'GET', '/me');
      assert.ok(me.wallets.every(wallet => wallet.active));
      console.log('PASS: guided registration rejects the wrong Adena wallet, preserves retired reservation, permits a replacement after expiry, and protects confirmed owner links');
      return;
    }

    const supplier = await account('supplier');
    const order = await call(buyer.context, 'POST', '/purchase-orders', { orgId: org.id, terms: body }, 201);
    const po = `/purchase-orders/${order.id}`;
    const poURL = `/app/orders/${order.id}`;
    const invite = await call(buyer.context, 'POST', `/organizations/${org.id}/invitations`, { kind: 'supplier', email: supplier.email, orderId: order.id }, 201);
    const supplierOrg = await call(supplier.context, 'POST', '/invitations/claim', { token: invite.token, profile: { ...profile, name: 'Browser QA supplier' }, lightweight: true });
    await supplier.page.goto('/app/settings');
    await supplier.page.getByRole('button', { name: 'Connect Adena', exact: true }).click();
    await review(supplier.page, 'Review wallet link');
    await openWallet(supplier.page);
    await confirmed(supplier.page);
    await supplier.page.getByRole('link', { name: 'Back to Settings' }).click();
    await review(supplier.page, 'Review registration');
    await openWallet(supplier.page);
    await confirmed(supplier.page);
    assert.equal((await call(supplier.context, 'GET', `/organizations/${supplierOrg.organizationId}`)).chain_revision, 1);

    stage = 'buyer edits the private draft and a stale revision is rejected';
    await budget();
    const beforeEdit = await call(buyer.context, 'GET', po);
    assert.equal(beforeEdit.agreement, 'DRAFT');
    assert.equal(beforeEdit.draftRevision, 2); // Claiming the supplier link relinks the draft once.
    await buyer.page.goto(`/app/orders/${order.id}/edit`);
    await buyer.page.getByRole('heading', { name: 'Edit draft' }).waitFor();
    await buyer.page.getByLabel('Notes').fill('Deliver to the rear loading bay.');
    await buyer.page.getByRole('button', { name: 'Save changes', exact: true }).click();
    await buyer.page.waitForURL(`**/app/orders/${order.id}`);
    await until(async () => (await call(buyer.context, 'GET', po)).draftRevision === 3, 'Draft edit was not recorded');
    await buyer.page.getByText('Draft v3', { exact: true }).waitFor();
    const editedDraft = await call(buyer.context, 'GET', po);
    assert.equal(editedDraft.draft.notes, 'Deliver to the rear loading bay.');
    await scan(buyer.page, 'order-draft-edited-mobile');

    await buyer.page.goto(`/app/orders/${order.id}/edit`);
    await buyer.page.getByLabel('Notes').fill('This form is now stale.');
    const otherNotes = 'Use the rear loading bay after noon.';
    await call(buyer.context, 'PATCH', `/purchase-orders/${order.id}/draft`, {
      orgId: org.id, draftRevision: editedDraft.draftRevision, terms: { ...editedDraft.draft, notes: otherNotes }
    });
    const saveDraft = buyer.page.getByRole('button', { name: 'Save changes', exact: true });
    await saveDraft.click();
    await buyer.page.getByText('Draft revision changed', { exact: false }).waitFor();
    const newestDraft = await call(buyer.context, 'GET', po);
    assert.equal(newestDraft.draftRevision, 4);
    assert.equal(newestDraft.draft.notes, otherNotes);
    assert.ok(await saveDraft.isDisabled());
    await buyer.page.getByText('Draft v3', { exact: true }).waitFor();
    assert.equal(await buyer.page.getByLabel('Notes').inputValue(), 'This form is now stale.');
    await scanWidths(buyer.page, 'draft-conflict');
    await buyer.page.getByRole('button', { name: 'Reload latest draft' }).click();
    await buyer.page.getByText('Draft v4', { exact: true }).waitFor();
    assert.equal(await buyer.page.getByLabel('Notes').inputValue(), otherNotes);
    assert.ok(await saveDraft.isEnabled());

    stage = 'share and wait without a false draft advancement';
    await budget();
    await buyer.page.goto(poURL);
    const offer = await review(buyer.page, 'Review share order');
    paused = true;
    await running;
    await openWallet(buyer.page);
    await buyer.page.getByText('Waiting for network verification', { exact: true }).waitFor();
    await until(async () => (await call(buyer.context, 'GET', `/signing-intents/${offer.id}`)).status === 'SUBMITTED', 'Wallet hash was not attached');
    assert.equal((await call(buyer.context, 'GET', po)).agreement, 'DRAFT');
    await call(supplier.context, 'GET', po, undefined, 404);
    await buyer.page.getByRole('link', { name: 'Back to order', exact: true }).click();
    await buyer.page.getByRole('button', { name: 'Review share order', exact: true }).click();
    await buyer.page.waitForURL(`**/app/signing/${offer.id}`);
    await buyer.page.getByText('Waiting for network verification', { exact: true }).waitFor();
    assert.equal(await buyer.page.getByRole('button', { name: 'Open Adena to sign' }).count(), 0);

    stage = 'pending offer survives API restart and becomes UNKNOWN before confirmation';
    await api.close();
    await listenApi();
    await buyer.page.reload();
    await buyer.page.getByText('Waiting for network verification', { exact: true }).waitFor();
    assert.equal((await call(buyer.context, 'GET', `/signing-intents/${offer.id}`)).status, 'SUBMITTED');
    // Age only the fixture's submission timestamp and run the real timeout check while deliberately not ingesting blocks.
    const aged = await pool.query("update chain_intents set updated_at=now()-interval '121 seconds' where id=$1 and state='SUBMITTED'", [offer.id]);
    assert.equal(aged.rowCount, 1);
    await syncOnce(db, c, rpc, 0);
    assert.equal((await call(buyer.context, 'GET', `/signing-intents/${offer.id}`)).status, 'UNKNOWN');
    await buyer.page.reload();
    await buyer.page.getByText('Waiting for network verification', { exact: true }).waitFor();
    assert.equal(await buyer.page.getByText('Confirmed on the network', { exact: true }).count(), 0);
    assert.equal(await buyer.page.getByRole('button', { name: 'Open Adena to sign' }).count(), 0);
    assert.equal((await call(buyer.context, 'GET', po)).agreement, 'DRAFT');
    await call(supplier.context, 'GET', po, undefined, 404);
    paused = false;
    await confirmed(buyer.page);
    assert.equal((await call(supplier.context, 'GET', po)).agreement, 'PENDING_SUPPLIER');

    stage = 'issue and claim one auditor grant';
    await budget();
    const auditor = await account('auditor', false);
    await buyer.page.goto(poURL);
    await openOrderSection(buyer.page, 'access');
    await buyer.page.getByRole('button', { name: 'Invite auditor', exact: true }).click();
    await buyer.page.getByLabel('Recipient email').fill(auditor.email);
    await buyer.page.getByRole('button', { name: 'Create invitation' }).click();
    const secret = buyer.page.locator('[data-invitation-link]');
    await secret.waitFor();
    await auditor.page.goto(await secret.textContent());
    await auditor.page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
    await auditor.page.getByRole('link', { name: 'Open shared order' }).click();
    await auditor.page.getByRole('heading', { name: 'Offered terms' }).waitFor();
    assert.equal(await auditor.page.getByRole('button', { name: /Review accept|Invite auditor/ }).count(), 0);
    assert.deepEqual(await call(auditor.context, 'GET', '/organizations'), []);
    await auditor.page.goto('/app');
    await auditor.page.getByRole('heading', { name: 'Orders shared with you' }).waitFor();
    assert.equal((await call(auditor.context, 'GET', '/audit-orders'))[0].id, order.id);
    await scan(auditor.page, 'shared-orders-mobile');

    stage = 'supplier acceptance with a missing wallet hash';
    await budget();
    await supplier.page.goto(poURL);
    await review(supplier.page, 'Review accept order');
    paused = true;
    await running;
    await supplier.page.evaluate(() => { window.qaWallet.mode = 'lost-callback'; });
    await openWallet(supplier.page);
    await supplier.page.getByText('Adena did not establish whether it sent the transaction.', { exact: false }).waitFor();
    await supplier.page.reload();
    await supplier.page.getByText('Waiting for network verification', { exact: true }).waitFor();
    assert.equal(await supplier.page.getByRole('button', { name: 'Open Adena to sign' }).count(), 0);
    assert.equal((await call(buyer.context, 'GET', po)).agreement, 'PENDING_SUPPLIER');
    paused = false;
    await confirmed(supplier.page);
    assert.equal((await call(buyer.context, 'GET', po)).agreement, 'ACCEPTED');
    assert.ok(ticks > 0);

    stage = 'buyer proposes an amendment and the supplier accepts it';
    await budget();
    await buyer.page.goto(poURL);
    await buyer.page.getByRole('button', { name: 'Propose amendment', exact: true }).click();
    await buyer.page.getByLabel('Due date').fill('2026-12-20');
    await review(buyer.page, 'Review amendment for signing');
    await openWallet(buyer.page);
    await confirmed(buyer.page);
    const pendingAmendment = await call(buyer.context, 'GET', po);
    assert.equal(pendingAmendment.pendingTerms.version, 2);
    assert.equal(pendingAmendment.terms.version, 1);
    await supplier.page.goto(poURL);
    await review(supplier.page, 'Review accept amendment');
    await openWallet(supplier.page);
    await confirmed(supplier.page);
    const amended = await call(buyer.context, 'GET', po);
    assert.equal(amended.pendingTerms, null);
    assert.equal(amended.terms.version, 2);
    assert.equal(amended.terms.body.dueDate, '2026-12-20');
    assert.equal(amended.agreement, 'ACCEPTED');

    stage = 'buyer records a signed delivery with private evidence';
    await budget();
    await writeFile(join(scratch, 'evidence.png'), evidencePng);
    await buyer.page.goto(poURL);
    const deliveries = buyer.page.locator('details#deliveries');
    await deliveries.locator(':scope > summary').waitFor();
    assert.equal(await deliveries.getAttribute('open'), null);
    await deliveries.locator(':scope > summary').press('Enter');
    await buyer.page.getByRole('button', { name: 'Record delivery', exact: true }).click();
    await buyer.page.getByLabel('Delivery reference').fill('DN-1');
    await buyer.page.getByLabel('Delivery date').fill('2026-12-06');
    await buyer.page.getByLabel('Delivered', { exact: true }).fill('5');
    await buyer.page.getByLabel('Accepted', { exact: true }).fill('5');
    await buyer.page.getByLabel('Damaged', { exact: true }).fill('0');
    await buyer.page.getByLabel('Rejected', { exact: true }).fill('0');
    await buyer.page.locator('input[type=file][name=evidence]').setInputFiles(join(scratch, 'evidence.png'));
    await buyer.page.getByRole('button', { name: 'Review receipt for signing' }).click();
    await buyer.page.waitForURL('**/app/signing/*');
    await openWallet(buyer.page);
    await confirmed(buyer.page);
    await scan(buyer.page, 'receipt-review-mobile');
    await buyer.page.getByRole('link', { name: 'Back to order', exact: true }).click();
    await buyer.page.getByText('DN-1', { exact: true }).waitFor();
    await buyer.page.getByText('Awaiting acknowledgement', { exact: true }).waitFor();
    await buyer.page.getByText('Download delivery evidence', { exact: true }).waitFor();
    assert.equal((await call(buyer.context, 'GET', `/purchase-orders/${order.id}/receipts`))[0].body.lines[0].accepted, '5000');
    await scan(buyer.page, 'order-received-mobile');

    stage = 'supplier notifies a shipment and acknowledges the receipt';
    await budget();
    await supplier.page.goto(poURL);
    await openOrderSection(supplier.page, 'deliveries');
    await supplier.page.getByRole('button', { name: 'Add shipment notice', exact: true }).click();
    await supplier.page.getByLabel('Shipment reference').fill('SHIP-1');
    await supplier.page.getByLabel('Expected arrival').fill('2026-12-10');
    await supplier.page.getByRole('button', { name: 'Save shipment notice' }).click();
    await supplier.page.getByText('Shipment notice saved. Receiving quantities are unchanged.', { exact: true }).waitFor();
    await supplier.page.reload();
    await openOrderSection(supplier.page, 'deliveries');
    await supplier.page.getByText('SHIP-1', { exact: true }).waitFor();
    await supplier.page.getByRole('button', { name: 'Review acknowledgement' }).click();
    await supplier.page.waitForURL('**/app/signing/*');
    await openWallet(supplier.page);
    await confirmed(supplier.page);
    await supplier.page.getByRole('link', { name: 'Back to order', exact: true }).click();
    await supplier.page.getByText('Acknowledged', { exact: true }).waitFor();

    stage = 'buyer calculates totals, keeps the printed override, and runs an invoice check';
    await budget();
    await buyer.page.goto(poURL);
    await openOrderSection(buyer.page, 'invoices');
    await buyer.page.getByRole('button', { name: 'Record invoice', exact: true }).click();
    await buyer.page.getByLabel('Invoice reference').fill('INV-1');
    await buyer.page.getByLabel('Invoice date').fill('2026-12-06');
    await buyer.page.getByLabel('Invoice SKU').fill('CARTON-14');
    await buyer.page.getByLabel('Order SKU').selectOption('CARTON-14');
    await buyer.page.getByLabel('Unit', { exact: true }).fill('each');
    await buyer.page.getByLabel('Billed quantity').fill('5');
    await buyer.page.getByLabel('Unit price').fill('2.60');
    await buyer.page.getByLabel('Line tax').fill('0.20');
    await buyer.page.getByLabel('Fees').fill('0.65');
    assert.equal(await buyer.page.getByLabel('Stated line total').inputValue(), '13.20');
    assert.equal(await buyer.page.getByLabel('Stated subtotal').inputValue(), '13.00');
    assert.equal(await buyer.page.getByLabel('Stated tax', { exact: true }).inputValue(), '0.20');
    assert.equal(await buyer.page.getByLabel('Stated total').inputValue(), '13.85');
    await buyer.page.getByLabel('Totals mode').selectOption('printed');
    await buyer.page.getByLabel('Stated total').fill('14.00');
    await buyer.page.getByLabel('Totals mode').selectOption('automatic');
    assert.equal(await buyer.page.getByLabel('Stated total').inputValue(), '13.85');
    await buyer.page.getByLabel('Totals mode').selectOption('printed');
    assert.equal(await buyer.page.getByLabel('Stated total').inputValue(), '14.00');
    await buyer.page.getByLabel('Totals mode').selectOption('automatic');
    await buyer.page.getByLabel('Line tax').fill('0');
    await buyer.page.getByLabel('Fees').fill('0');
    assert.equal(await buyer.page.getByLabel('Stated total').inputValue(), '13.00');
    await buyer.page.getByRole('button', { name: 'Save invoice', exact: true }).click();
    await buyer.page.getByText('Invoice version 1 saved.', { exact: true }).waitFor();
    await buyer.page.getByRole('button', { name: 'Run invoice check', exact: true }).click();
    await buyer.page.getByText('Invoice check saved. Review the result below.', { exact: true }).waitFor();
    await buyer.page.getByText('No differences in this comparison.', { exact: true }).waitFor();
    await buyer.page.getByRole('button', { name: 'Mark reviewed' }).click();
    await buyer.page.getByText('Check marked reviewed. This does not approve the invoice for payment.', { exact: true }).waitFor();
    await buyer.page.getByRole('link', { name: 'Download CSV' }).waitFor();
    await scan(buyer.page, 'order-invoice-check-mobile');

    stage = 'buyer corrects the invoice and earlier records are collapsed and accessible';
    await budget();
    await buyer.page.getByRole('button', { name: 'Record correction', exact: true }).click();
    assert.equal(await buyer.page.getByLabel('Totals mode').inputValue(), 'printed');
    assert.equal(await buyer.page.getByLabel('Stated total').inputValue(), '13.00');
    await buyer.page.getByLabel('Invoice reference').fill('INV-1A');
    await buyer.page.getByLabel('Correction reason').fill('Corrected invoice reference');
    await buyer.page.getByRole('button', { name: 'Save correction' }).click();
    await buyer.page.getByText('Invoice version 2 saved.', { exact: true }).waitFor();
    const invoiceHistory = buyer.page.locator('summary').filter({ hasText: 'See previous invoice versions' });
    const checkHistory = buyer.page.locator('summary').filter({ hasText: 'See previous checks' });
    await invoiceHistory.waitFor();
    await checkHistory.waitFor();
    assert.equal(await buyer.page.getByText('Superseded', { exact: true }).count(), 1);
    assert.equal(await buyer.page.getByText('Current', { exact: true }).count(), 1);
    assert.equal(await buyer.page.getByText('Superseded', { exact: true }).isVisible(), false);
    assert.equal(await buyer.page.getByText('Earlier records', { exact: true }).isVisible(), false);
    await invoiceHistory.press('Enter');
    await buyer.page.getByText('Superseded', { exact: true }).waitFor();
    await checkHistory.press('Enter');
    await buyer.page.getByText('Earlier records', { exact: true }).waitFor();
    const terms = await openOrderSection(buyer.page, 'terms');
    const termsHistory = terms.locator('summary').filter({ hasText: 'See previous terms' });
    assert.equal(await terms.getByText('Version 1', { exact: true }).isVisible(), false);
    await termsHistory.press('Enter');
    await terms.getByText('Version 1', { exact: true }).waitFor();
    assert.equal((await call(buyer.context, 'GET', `/purchase-orders/${order.id}/invoices`)).filter((row) => row.current).length, 1);
    assert.equal((await call(supplier.context, 'GET', `/purchase-orders/${order.id}/invoices`, undefined, 200)).length, 2);
    await scanWidths(buyer.page, 'order-history-open');

    stage = 'buyer reviews the corrected invoice before closing';
    await budget();
    await buyer.page.goto(poURL);
    await openOrderSection(buyer.page, 'invoices');
    await buyer.page.getByRole('button', { name: 'Run invoice check', exact: true }).click();
    await buyer.page.getByText('Invoice check saved. Review the result below.', { exact: true }).waitFor();
    await buyer.page.getByRole('button', { name: 'Mark reviewed' }).click();
    await buyer.page.getByText('Check marked reviewed. This does not approve the invoice for payment.', { exact: true }).waitFor();

    stage = 'buyer raises a signed issue with evidence';
    await openOrderSection(buyer.page, 'issues');
    await buyer.page.getByRole('button', { name: 'Raise an issue', exact: true }).click();
    await buyer.page.getByLabel('Issue type').selectOption('invoice');
    await buyer.page.getByLabel('About').selectOption({ label: 'Invoice INV-1A v2' });
    await buyer.page.getByLabel('What is wrong').fill('The tape line was billed above the agreed unit price.');
    await buyer.page.locator('input[type=file][name=evidence]').setInputFiles(join(scratch, 'evidence.png'));
    await review(buyer.page, 'Review issue for signing');
    await openWallet(buyer.page);
    await confirmed(buyer.page);
    await buyer.page.getByRole('link', { name: 'Back to order', exact: true }).click();
    await buyer.page.getByText('The tape line was billed above the agreed unit price.', { exact: true }).waitFor();
    await buyer.page.getByText('Awaiting response', { exact: true }).waitFor();
    const cases = await call(buyer.context, 'GET', `/purchase-orders/${order.id}/discrepancies`);
    assert.equal(cases.length, 1);
    assert.equal(cases[0].body.affected.type, 'invoice');
    assert.equal(cases[0].body.evidence.length, 1);

    stage = 'supplier responds to the issue with evidence';
    await budget();
    await supplier.page.goto(poURL);
    await openOrderSection(supplier.page, 'issues');
    await supplier.page.getByRole('button', { name: 'View issue', exact: true }).click();
    await supplier.page.getByLabel('Your response').fill('We issued credit note CN-88 for the tape price difference.');
    await supplier.page.locator('input[type=file][name=evidence]').setInputFiles(join(scratch, 'evidence.png'));
    await review(supplier.page, 'Review response for signing');
    await openWallet(supplier.page);
    await confirmed(supplier.page);
    await supplier.page.getByRole('link', { name: 'Back to order', exact: true }).click();
    await supplier.page.getByRole('button', { name: 'View issue', exact: true }).click();
    await supplier.page.getByRole('paragraph').filter({ hasText: /^Response recorded$/ }).waitFor();
    await supplier.page.getByText('Awaiting resolution', { exact: true }).waitFor();

    stage = 'buyer proposes a resolution and the supplier accepts it';
    await budget();
    await buyer.page.goto(poURL);
    await openOrderSection(buyer.page, 'issues');
    await buyer.page.getByRole('button', { name: 'View issue', exact: true }).click();
    await buyer.page.getByLabel('Outcome').selectOption('invoice_correction');
    await buyer.page.locator('input[name="reference"]').fill('CN-88');
    await buyer.page.locator('textarea[name="summary"]').fill('Supplier credits £4.00 against the tape line.');
    await review(buyer.page, 'Review resolution for signing');
    await openWallet(buyer.page);
    await confirmed(buyer.page);
    await supplier.page.goto(poURL);
    await openOrderSection(supplier.page, 'issues');
    await supplier.page.getByRole('button', { name: 'View issue', exact: true }).click();
    await supplier.page.getByText('Awaiting decision', { exact: true }).waitFor();
    await review(supplier.page, 'Review accepting resolution');
    await openWallet(supplier.page);
    await confirmed(supplier.page);
    await supplier.page.getByRole('link', { name: 'Back to order', exact: true }).click();
    await supplier.page.getByRole('button', { name: 'View issue', exact: true }).click();
    await supplier.page.getByText('Resolved', { exact: true }).first().waitFor();
    assert.equal((await call(buyer.context, 'GET', `/purchase-orders/${order.id}/discrepancies`))[0].resolved, true);

    stage = 'buyer proposes closure and the supplier accepts';
    await buyer.page.goto(poURL);
    await buyer.page.getByRole('heading', { name: 'Order actions', exact: true }).waitFor();
    await buyer.page.getByRole('button', { name: 'Propose closure', exact: true }).click();
    await buyer.page.getByRole('link', { name: 'Review invoice checks', exact: true }).click();
    await buyer.page.getByRole('heading', { name: 'Invoice checks', exact: true }).waitFor();
    assert.equal(new URL(buyer.page.url()).hash, '#invoices');
    await buyer.page.getByLabel('Remaining quantities').selectOption('complete');
    await buyer.page.getByLabel('Explanation').fill('All goods received and the invoice difference was resolved.');
    await review(buyer.page, 'Review closure for signing');
    await openWallet(buyer.page);
    await confirmed(buyer.page);
    assert.equal((await call(buyer.context, 'GET', po)).terminal.operation, 'close_propose');
    await supplier.page.goto(poURL);
    await review(supplier.page, 'Review accept closure');
    await openWallet(supplier.page);
    await confirmed(supplier.page);
    await supplier.page.getByRole('link', { name: 'Back to order', exact: true }).click();
    await supplier.page.getByText('Completed', { exact: true }).first().waitFor();
    assert.equal((await call(buyer.context, 'GET', po)).agreement, 'COMPLETED');

    stage = 'notifications inbox marks shared actions read';
    const notices = await call(supplier.context, 'GET', '/notifications?limit=100');
    assert.ok(notices.length > 0);
    assert.ok(notices.some((row) => !row.read_at));
    await supplier.page.goto('/app/notifications');
    await supplier.page.getByRole('heading', { name: 'Notifications' }).waitFor();
    await supplier.page.getByText(/^\d+ unread$/).waitFor();
    await supplier.page.getByRole('button', { name: 'Mark all read', exact: true }).click();
    await supplier.page.getByText('All read', { exact: true }).waitFor();
    assert.ok((await call(supplier.context, 'GET', '/notifications?limit=100')).every((row) => row.read_at));
    await scanWidths(supplier.page, 'notifications');

    stage = 'order activity filter, transaction detail, documents preview and supplier search';
    await buyer.page.goto(poURL);
    const activityCard = (await openOrderSection(buyer.page, 'activity')).locator('section');
    await buyer.page.getByRole('heading', { name: 'Activity' }).waitFor();
    await buyer.page.getByLabel('Filter recorded activity').selectOption('gno.create');
    await buyer.page.getByText('Clear filter', { exact: true }).waitFor();
    await until(async () => (await activityCard.locator('ol > li').count()) === 1, 'Activity filter did not narrow the list');
    assert.match(await activityCard.locator('ol > li').first().innerText(), /Order created/);
    await scanWidths(buyer.page, 'order-activity-filter');
    const transactionOpener = activityCard.getByRole('button', { name: 'View transaction details for Order created' });
    await transactionOpener.press('Enter');
    const transaction = buyer.page.getByRole('dialog', { name: 'Transaction detail' });
    await transaction.getByText('Confirmed in a block', { exact: true }).waitFor();
    const closeTransaction = transaction.getByRole('button', { name: 'Close dialog' });
    const copyHash = transaction.getByRole('button', { name: 'Copy transaction hash' });
    await until(() => closeTransaction.evaluate(el => document.activeElement === el), 'Transaction dialog did not receive focus');
    await buyer.page.keyboard.press('Shift+Tab');
    assert.ok(await copyHash.evaluate(el => document.activeElement === el));
    await buyer.page.keyboard.press('Tab');
    assert.ok(await closeTransaction.evaluate(el => document.activeElement === el));
    await buyer.page.keyboard.press('Tab');
    assert.ok(await transaction.getByRole('region', { name: 'Dialog content' }).evaluate(el => document.activeElement === el));
    await scanWidths(buyer.page, 'transaction-detail');
    await buyer.page.keyboard.press('Escape');
    await transaction.waitFor({ state: 'hidden' });
    assert.ok(await transactionOpener.evaluate(el => document.activeElement === el));
    await buyer.page.getByRole('button', { name: 'Clear filter', exact: true }).click();

    const documentCard = (await openOrderSection(buyer.page, 'documents')).locator('section');
    await documentCard.getByText('evidence.png', { exact: true }).first().waitFor();
    await documentCard.getByText('Stored and integrity-checked', { exact: true }).first().waitFor();
    const evidenceOpener = documentCard.getByRole('button', { name: 'Preview evidence.png', exact: true }).first();
    await evidenceOpener.press('Enter');
    const evidencePreview = buyer.page.getByRole('dialog', { name: 'evidence.png' });
    const image = evidencePreview.locator('img');
    await image.waitFor();
    assert.ok(await image.evaluate(async (element) => { await element.decode(); return element.naturalWidth > 0; }));
    await scanWidths(buyer.page, 'evidence-preview');
    await buyer.page.keyboard.press('Escape');
    await evidencePreview.waitFor({ state: 'hidden' });
    assert.ok(await evidenceOpener.evaluate(el => document.activeElement === el));
    const downloaded = buyer.page.waitForEvent('download', { timeout: 12_000 });
    await documentCard.getByRole('button', { name: 'Download evidence.png', exact: true }).first().click();
    const file = await downloaded;
    assert.equal(file.suggestedFilename(), 'evidence.png');
    assert.deepEqual(await readFile(await file.path()), evidencePng);

    await buyer.page.goto('/app/suppliers');
    await buyer.page.getByLabel('Search suppliers').fill('no such supplier');
    await buyer.page.getByText('No matching relationships', { exact: true }).waitFor();
    await buyer.page.getByText(/^0 of 1 relationship/).waitFor();
    await buyer.page.getByRole('button', { name: 'Clear supplier search' }).click();
    await buyer.page.getByText(/^1 relationship/).waitFor();
    assert.equal(await buyer.page.getByLabel('Search suppliers').inputValue(), '');
    await scanWidths(buyer.page, 'suppliers');

    stage = 'buyer revokes the auditor grant';
    await buyer.page.goto(poURL);
    await openOrderSection(buyer.page, 'access');
    await buyer.page.getByRole('button', { name: /^Revoke access for auditor/ }).click();
    await buyer.page.getByRole('button', { name: 'Confirm revoke', exact: true }).click();
    await buyer.page.getByText('No auditor has claimed access to this order.', { exact: true }).waitFor();
    const grants = await call(buyer.context, 'GET', `/purchase-orders/${order.id}/auditors?orgId=${org.id}`);
    assert.deepEqual(grants.filter((row) => row.active), []);
    await auditor.page.goto('/audit');
    await auditor.page.getByText('No orders have been shared with this account.', { exact: true }).waitFor();
    assert.deepEqual(await call(auditor.context, 'GET', '/audit-orders'), []);

    stage = 'owner nominates a member and that wallet accepts ownership';
    const colleague = await account('receiver');
    const inviteMember = await call(buyer.context, 'POST', `/organizations/${org.id}/invitations`, { kind: 'member', email: colleague.email, role: 'admin' }, 201);
    await colleague.page.goto(`${baseURL}/invitations/accept#token=${inviteMember.token}`);
    await colleague.page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
    await colleague.page.getByText('Workspace access granted', { exact: true }).waitFor();
    await colleague.page.getByRole('link', { name: 'Open workspace' }).click();
    await colleague.page.goto('/app/settings');
    await colleague.page.getByRole('button', { name: 'Connect Adena', exact: true }).click();
    await review(colleague.page, 'Review wallet link');
    await openWallet(colleague.page);
    await confirmed(colleague.page);
    await colleague.page.getByRole('link', { name: 'Back to Settings' }).click();
    const colleagueWallet = (await call(colleague.context, 'GET', '/me')).wallets[0];
    const signatories = await call(buyer.context, 'GET', `/organizations/${org.id}/signatories`);
    assert.ok(signatories.some((row) => row.id === colleagueWallet.id));
    await buyer.page.goto('/app/settings');
    await buyer.page.getByLabel('Nominated owner wallet').selectOption(colleagueWallet.id);
    await review(buyer.page, 'Review owner nomination');
    await openWallet(buyer.page);
    await confirmed(buyer.page);
    assert.equal((await call(buyer.context, 'GET', `/organizations/${org.id}`)).next_owner_binding_id, colleagueWallet.id);
    await colleague.page.goto('/app/settings');
    await review(colleague.page, 'Review accepting ownership');
    await openWallet(colleague.page);
    await confirmed(colleague.page);
    assert.equal((await call(colleague.context, 'GET', `/organizations/${org.id}`)).owner_binding_id, colleagueWallet.id);
    assert.equal((await call(buyer.context, 'GET', '/organizations')).find((row) => row.id === org.id).role, 'admin');
    assert.equal((await call(colleague.context, 'GET', '/organizations')).find((row) => row.id === org.id).role, 'owner');

    stage = 'public demo tour is read-only and accessible';
    const demo = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    const demoPage = await demo.newPage();
    demoPage.setDefaultTimeout(12000);
    await demoPage.goto('/');
    assert.ok(await demoPage.getByRole('link', { name: 'Demo', exact: true }).count());
    await demoPage.getByRole('link', { name: 'Demo', exact: true }).first().click();
    await demoPage.getByRole('heading', { name: /Follow one purchase order/ }).waitFor();
    assert.equal(await demoPage.getByText('Confirmed on the network', { exact: true }).count(), 0);
    await demoPage.getByRole('button', { name: /^Supplier/ }).click();
    await demoPage.getByText('You accept the version you can fulfil', { exact: true }).waitFor();
    await demoPage.getByRole('button', { name: /Resolve and close/ }).click();
    await demoPage.getByText('You propose, then confirm the close', { exact: true }).waitFor();
    assert.ok(!/[0-9a-f]{40}/i.test(await demoPage.locator('#walkthrough').innerText()));
    const demoProof = demoPage.locator('#onyx-proof');
    await demoProof.getByRole('heading', { name: 'Proof from a separate Onyx order' }).waitFor();
    await demoProof.locator('summary').filter({ hasText: 'Supplier accepts closure' }).press('Enter');
    await demoProof.getByText('a31c8383579aafe71fad124ef1979248551c4b13d5c936d9cbfc0ed814f8bd87', { exact: true }).waitFor();
    await scan(demoPage, 'demo-mobile');
    await demoPage.setViewportSize({ width: 1440, height: 900 });
    await scan(demoPage, 'demo-desktop');
    await demo.close();

    console.log('PASS: two-wallet local signed workflow, API restart and UNKNOWN before confirmation, draft conflict/reload, notifications, activity filters, keyboard dialog focus, evidence preview and exact-byte download, supplier search, and 390/1440 px accessibility and overflow checks');
  } catch (failure) {
    await mkdir('screens', { recursive: true });
    let failIndex = 0;
    for (const context of browser?.contexts() ?? []) for (const page of context.pages()) {
      if (page.isClosed()) continue;
      const path = `screens/fail-${Date.now()}-${++failIndex}.png`;
      await page.screenshot({ path, fullPage: true, mask: [page.locator('[data-invitation-link]')] }).catch(() => {});
      console.error(`${new URL(page.url()).pathname} (${path})`);
    }
    throw failure;
  } finally {
    clearInterval(timer);
    await running;
    await browser?.close();
    vite?.kill();
    await api?.close();
    if (home) await run('wsl.exe', [...wsl, 'stop', home, chainPort], { timeout: 8000 }).catch(() => {});
    node?.kill();
    await pool.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
    await rm(scratch, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`FAIL: ${stage}: ${error.message.split('\n').slice(0, 12).join('\n')}`);
  console.error((error.stack ?? '').split('\n').find((line) => line.includes('browser-signed.mjs:')) ?? 'No test line');
  process.exitCode = 1;
});
