import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import type { AddressInfo } from 'node:net';
import { startServer } from '../src/server/app.js';
import { initSpecs } from '../src/server/init.js';
import { lintContent } from '../src/server/lintCore.js';
import { findRefs, renameSpec } from '../src/server/specOps.js';
import { loadSpecs } from '../src/server/store.js';
import { validateSpecs } from '../src/server/validate.js';

/** A temporary specs directory made from the rdra template. */
async function rdra(t: TestContext, samples = true): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'specifian-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const dir = path.join(root, 'rdra');
  await initSpecs(dir, { template: 'rdra', samples });
  return dir;
}

async function edit(dir: string, file: string, from: string, to: string): Promise<void> {
  const target = path.join(dir, file);
  const text = await fs.readFile(target, 'utf-8');
  assert.ok(text.includes(from), `${file} should contain ${from}`);
  await fs.writeFile(target, text.replace(from, to));
}

const summary = async (dir: string): Promise<string[]> =>
  (await validateSpecs(dir)).issues.map((i) => `${i.severity} ${i.rule} ${i.specId} ${i.path}`);

test('the rdra template is clean with and without samples', async (t) => {
  assert.deepEqual(await summary(await rdra(t)), []);
  const empty = await rdra(t, false);
  assert.deepEqual(await summary(empty), []);
  const specs = (await loadSpecs(empty)).filter((s) => !s.isIndex && s.slug !== '_template');
  assert.deepEqual(specs, []);
});

test('the default template is clean and has no separate samples', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'specifian-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await initSpecs(path.join(root, 'specs'));
  assert.deepEqual(await summary(path.join(root, 'specs')), []);
  await assert.rejects(initSpecs(path.join(root, 'a'), { samples: false }), /--no-samples/);
  await assert.rejects(initSpecs(path.join(root, 'a'), { template: 'nope' }), /Available: default, rdra/);
});

test('a spec created from any rdra template has the right shape', async (t) => {
  const dir = await rdra(t);
  for (const spec of (await loadSpecs(dir)).filter((s) => s.slug === '_template')) {
    const name = `${spec.category}/_template.mdx`;
    await fs.copyFile(path.join(dir, name), path.join(dir, spec.category, 'new-one.mdx'));
  }
  const errors = (await validateSpecs(dir)).issues.filter((i) => i.severity === 'error');
  assert.deepEqual(errors, []);
});

test('front-matter references become links', async (t) => {
  const dir = await rdra(t);
  assert.deepEqual(await findRefs(dir, 'information:customer'), [
    'information:order',
    'usecases:search-customers',
    'usecases:search-orders',
  ]);
});

test('validate reports unknown references, broken links and gaps', async (t) => {
  const dir = await rdra(t);
  await edit(dir, 'usecases/search-orders.mdx', 'ref: order', 'ref: ordr');
  await edit(dir, 'states/order-status.mdx', 'from: 未出荷', 'from: 未発送');
  await edit(dir, 'conditions/search-range.mdx', '## 決まり', '[[information:nothing]]');
  assert.deepEqual((await summary(dir)).sort(), [
    'error reference states:order-status /transitions/1/from',
    'error reference usecases:search-orders /information/0/ref',
    'error wikilink conditions:search-range /',
    'warning coverage information:order /',
  ]);
});

test('validate reports files that cannot be parsed, every time', async (t) => {
  const dir = await rdra(t);
  await edit(dir, 'information/order.mdx', 'title: 注文', 'title: [注文');
  await edit(dir, 'information/customer.mdx', '一度でも', '{一度でも');
  for (let i = 0; i < 2; i++) {
    const rules = (await summary(dir)).filter((s) => s.startsWith('error'));
    assert.deepEqual(rules.sort(), ['error mdx information:customer /', 'error yaml information:order /']);
  }
});

test('lint reports unknown references before saving', async (t) => {
  const dir = await rdra(t);
  const content = '---\ntitle: x\nstatus: 仮\ninformation:\n  - { ref: nope }\n---\n';
  const issues = await lintContent(dir, { content, category: 'usecases', slug: 'x' });
  assert.deepEqual(issues.map((i) => i.rule), ['reference']);
});

test('rename rewrites front-matter references and keeps the rest of the file', async (t) => {
  const dir = await rdra(t);
  await edit(dir, 'usecases/search-orders.mdx', 'information:', 'information: # コメント');
  const before = await fs.readFile(path.join(dir, 'usecases/search-orders.mdx'), 'utf-8');
  const result = await renameSpec(dir, 'information:customer', 'information:client');
  assert.deepEqual(result.rewrittenFiles, [
    'information:order',
    'usecases:search-customers',
    'usecases:search-orders',
  ]);
  const after = await fs.readFile(path.join(dir, 'usecases/search-orders.mdx'), 'utf-8');
  assert.equal(after, before.replace('ref: customer', 'ref: client'));
  assert.deepEqual(await summary(dir), []);
});

test('the server listens on this machine only unless told otherwise', async (t) => {
  const dir = await rdra(t);
  for (const [host, expected] of [[undefined, '127.0.0.1'], ['0.0.0.0', '0.0.0.0']] as const) {
    const srv = await startServer({ specsDir: dir, port: 0, host });
    const { address, port } = srv.server.address() as AddressInfo;
    assert.equal(address, expected);
    const status = await new Promise((resolve, reject) => {
      http
        .get({ host: '127.0.0.1', port, path: '/api/validation', agent: false }, (res) => {
          res.resume();
          resolve(res.statusCode);
        })
        .on('error', reject);
    });
    assert.equal(status, 200);
    srv.close();
  }
});
