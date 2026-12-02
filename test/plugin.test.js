'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {standIn, tmp, config, build, plan, DatacirclePlugin, webpack} = require('./helpers.js');
const {_kept} = require('../lib/api.js');

const BEST = {
  api: 'Employee email', slug: 'email-finder', sheetPage: 'https://datacircle.dev/email-finder-api-pricing',
  bestPage: 'https://datacircle.dev/best-email-finder-api', total: 2, plans: [plan('Alpha', 1), plan('Beta', 2)],
};

test('best: the API called once with gzip, its plans cut to the fields asked, source its best page', async () => {
  const api = await standIn({'/apis/email-finder/best': [200, BEST]});
  try {
    const dir = tmp();
    const out = await build(config(dir,
      `export {default as best, source, error} from "datacircle:best/email-finder?limit=2&fields=provider,rank,page";\n` +
      `export {default as again} from "datacircle:best/email-finder?limit=2&fields=provider,rank,page";\n`,
      new DatacirclePlugin({baseUrl: api.base})));
    assert.deepEqual(out.errors, []);
    assert.equal(api.seen.length, 1);
    assert.equal(api.seen[0].search, '?limit=2');
    assert.match(api.seen[0].headers['accept-encoding'], /gzip/);
    assert.deepEqual(out.exports.best.plans, [
      {provider: 'Alpha', rank: 1, page: BEST.plans[0].page}, {provider: 'Beta', rank: 2, page: BEST.plans[1].page}]);
    assert.equal(out.exports.best.total, 2);
    assert.equal(out.exports.source, 'https://datacircle.dev/best-email-finder-api');
    assert.equal(out.exports.error, null);
    assert.equal(out.exports.again, out.exports.best);
    assert.doesNotMatch(out.text, /pricingPage/);
  } finally { await api.close(); }
});

test('plans: each search key passed on, empty ones left out, the fields option for every module', async () => {
  const found = {total: 7, offset: 2, sheetPage: 'https://datacircle.dev/email-finder-api-pricing', plans: [plan('Gamma', 3)]};
  const api = await standIn({'/plans': [200, found]});
  try {
    const out = await build(config(tmp(),
      `export {default as plans, source} from "datacircle:plans?api=email-finder&query=gamma%20pro&sort=price&limit=1&offset=2&fields=";\n`,
      new DatacirclePlugin({baseUrl: api.base, fields: ['provider', 'perThousand']})));
    assert.deepEqual(out.errors, []);
    assert.equal(api.seen[0].search, '?api=email-finder&query=gamma+pro&sort=price&limit=1&offset=2');
    assert.deepEqual(out.exports.plans, {...found, plans: [{provider: 'Gamma', perThousand: 4.5}]});
    assert.equal(out.exports.source, found.sheetPage);
  } finally { await api.close(); }
});

test('providers: plans=best passed on and cut; plans=none has no plans to cut', async () => {
  const apis = [{api: 'Employee email', slug: 'email-finder', rank: 3, sheetPage: 's', bestPage: 'b', planCount: 2}];
  const api = await standIn({
    '/providers/bright-data?plans=best': [200, {provider: 'Bright Data', slug: 'bright-data', website: 'w',
      apis: [{...apis[0], plans: [plan('Bright Data', 3)]}]}],
    '/providers/bright-data?plans=none': [200, {provider: 'Bright Data', slug: 'bright-data', website: 'w', apis}],
  });
  try {
    const out = await build(config(tmp(),
      `export {default as best, source} from "datacircle:providers/bright-data?plans=best&fields=plan,score";\n` +
      `export {default as none} from "datacircle:providers/bright-data?plans=none&fields=plan";\n`,
      new DatacirclePlugin({baseUrl: api.base})));
    assert.deepEqual(out.errors, []);
    assert.deepEqual(out.exports.best.apis[0].plans, [{plan: 'Pro', score: 87}]);
    assert.equal(out.exports.best.apis[0].planCount, 2);
    assert.deepEqual(out.exports.none.apis, apis);
    assert.equal(out.exports.source, 'https://datacircle.dev');
  } finally { await api.close(); }
});

test('apis: every API, from CommonJS too', async () => {
  const list = [{api: 'Employee email', slug: 'email-finder', plans: 9, providers: 3, sheetPage: 's', bestPage: 'b', best: null}];
  const api = await standIn({'/apis': [200, list]});
  try {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, 'other.cjs'), 'const {default: apis, source} = require("datacircle:apis");\nmodule.exports = {apis, source};\n');
    const out = await build(config(dir, `export {default as apis} from "datacircle:apis";\nexport {default as cjs} from "./other.cjs";\n`,
      new DatacirclePlugin({baseUrl: api.base})));
    assert.deepEqual(out.errors, []);
    assert.deepEqual(out.exports.apis, list);
    assert.deepEqual(out.exports.cjs, {apis: list, source: 'https://datacircle.dev'});
    assert.equal(api.seen.length, 1);
  } finally { await api.close(); }
});

test('a module that does not exist, a search key a module does not take, a field no plan has: the build stops and says why', async () => {
  const api = await standIn({'/apis/email-finder/best': [200, BEST]});
  try {
    for (const [request, words] of [
      ['datacircle:bests/email-finder', /no module datacircle:bests\/email-finder\. The modules are datacircle:apis, datacircle:best\/<api slug>/],
      ['datacircle:best', /no module datacircle:best\. /],
      ['datacircle:apis?limit=3', /datacircle:apis takes no search/],
      ['datacircle:best/email-finder?sort=price', /datacircle:best takes limit, fields/],
      ['datacircle:best/email-finder?fields=provider,colour', /no plan has the field colour\. A plan's fields: provider, api, plan/],
      ['datacircle:toString', /no module datacircle:toString/],
    ]) {
      const out = await build(config(tmp(), `export {default} from "${request}";\n`, new DatacirclePlugin({baseUrl: api.base})));
      assert.equal(out.errors.length, 1, request);
      assert.match(out.errors[0], words, request);
    }
  } finally { await api.close(); }
});

test('a call the API refuses stops the build with its words, even with onError "warn"', async () => {
  const api = await standIn({
    '/apis/nope/best': [404, {error: 'No API has the slug nope.', slugs: ['email-finder']}],
    '/plans': [400, {error: 'sort must be one of: score, provider, price'}],
  });
  try {
    let out = await build(config(tmp(), `export {default} from "datacircle:best/nope";\n`, new DatacirclePlugin({baseUrl: api.base, onError: 'warn'})));
    assert.equal(out.errors.length, 1);
    assert.match(out.errors[0], /GET http:\/\/127\.0\.0\.1:\d+\/apis\/nope\/best answered 404: No API has the slug nope\./);
    out = await build(config(tmp(), `export {default} from "datacircle:plans?sort=cost";\n`, new DatacirclePlugin({baseUrl: api.base})));
    assert.match(out.errors[0], /answered 400: sort must be one of: score, provider, price/);
  } finally { await api.close(); }
});

test('a 429 waits its Retry-After and calls again', async () => {
  let n = 0;
  const api = await standIn({'/apis': () => (++n === 1 ? [429, {error: 'Too many calls'}, {'Retry-After': '1'}] : [200, []])});
  try {
    const started = Date.now();
    const out = await build(config(tmp(), `export {default} from "datacircle:apis";\n`, new DatacirclePlugin({baseUrl: api.base})));
    assert.deepEqual(out.errors, []);
    assert.equal(n, 2);
    assert.ok(Date.now() - started >= 1000);
  } finally { await api.close(); }
});

test('the API down: the build stops, or with onError "warn" builds on with an empty module that says why', async () => {
  const api = await standIn({'/plans': [503, '<html>down</html>']});
  try {
    let out = await build(config(tmp(), `export {default} from "datacircle:plans?api=x";\n`, new DatacirclePlugin({baseUrl: api.base})));
    assert.equal(out.errors.length, 1);
    assert.match(out.errors[0], /answered 503: <html>down<\/html>/);
    out = await build(config(tmp(), `export {default as plans, error, source} from "datacircle:plans?api=x&offset=20";\n`,
      new DatacirclePlugin({baseUrl: api.base, onError: 'warn'})));
    assert.deepEqual(out.errors, []);
    assert.equal(out.warnings.length, 1);
    assert.match(out.warnings[0], /answered 503/);
    assert.deepEqual(out.exports.plans, {total: 0, offset: 20, plans: []});
    assert.match(out.exports.error, /answered 503/);
    assert.equal(out.exports.source, 'https://datacircle.dev');
  } finally { await api.close(); }
});

test('no answer at all: a soft failure too', async () => {
  const api = await standIn({});
  const base = api.base;
  await api.close();
  const out = await build(config(tmp(), `export {default as apis, error} from "datacircle:apis";\n`,
    new DatacirclePlugin({baseUrl: base, onError: 'warn'})));
  assert.deepEqual(out.errors, []);
  assert.deepEqual(out.exports.apis, []);
  assert.match(out.exports.error, /GET http:\/\/127\.0\.0\.1:\d+\/apis failed: /);
});

test('options are checked', () => {
  assert.throws(() => new DatacirclePlugin({field: ['x']}), /unknown option "field"\. The options are: onError, fields\./);
  assert.throws(() => new DatacirclePlugin({onError: 'ignore'}), /onError is "throw" or "warn"/);
  assert.throws(() => new DatacirclePlugin({fields: 'provider'}), /fields is a list/);
  assert.throws(() => new DatacirclePlugin({fields: []}), /fields is a list/);
  assert.throws(() => new DatacirclePlugin('x'), /the options are an object/);
  assert.doesNotThrow(() => new DatacirclePlugin());
});

test('the filesystem cache never ships an older build\'s data; a rebuild in watch mode calls the API no more', async () => {
  let n = 0;
  const api = await standIn({'/apis/email-finder/best': () => [200, {...BEST, total: ++n}]});
  try {
    const dir = tmp();
    const cache = {type: 'filesystem', cacheDirectory: path.join(dir, '.cache')};
    const entry = `export {default as best} from "datacircle:best/email-finder";\n`;
    let out = await build(config(dir, entry, new DatacirclePlugin({baseUrl: api.base}), {cache}));
    assert.equal(out.exports.best.total, 1);
    _kept.clear(); // a new process
    out = await build(config(dir, entry, new DatacirclePlugin({baseUrl: api.base}), {cache}));
    assert.deepEqual(out.errors, []);
    assert.equal(out.exports.best.total, 2);
    assert.equal(n, 2);

    _kept.clear();
    const compiler = webpack(config(dir, entry + `export const x = 1;\n`, new DatacirclePlugin({baseUrl: api.base}), {cache}));
    const totals = [];
    await new Promise((resolve, reject) => {
      const watching = compiler.watch({aggregateTimeout: 50}, (err, stats) => {
        if (err || stats.hasErrors()) return reject(err || new Error(stats.toString()));
        const file = path.join(dir, 'dist', 'main.js');
        delete require.cache[file];
        totals.push(require(file).best.total);
        if (totals.length === 1) setTimeout(() => fs.writeFileSync(path.join(dir, 'entry.js'), entry + `export const x = 2;\n`), 300);
        else watching.close(() => compiler.close(resolve));
      });
    });
    assert.deepEqual(totals, [3, 3]);
    assert.equal(n, 3);
  } finally { await api.close(); }
});
