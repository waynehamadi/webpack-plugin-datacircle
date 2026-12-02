'use strict';
// A stand-in for the API on 127.0.0.1 and a webpack build of an entry, its exports read back.

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const webpack = require('webpack');
const DatacirclePlugin = require('..');

const plan = (provider, rank, extra = {}) => ({
  provider, api: 'Employee email', plan: 'Pro', rank, score: 90 - rank, perThousand: rank * 1.5,
  page: `https://datacircle.dev/find-email-apis/${provider.toLowerCase()}/pro`, website: null, pricingPage: null, docs: null,
  pay: 49, currency: 'USD', ...extra,
});

// routes: { 'GET /path?query': (req, url) => [status, body, headers] } or a fixed [status, body, headers]
async function standIn(routes) {
  const seen = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    seen.push({path: url.pathname, search: url.search, headers: req.headers});
    const key = `${url.pathname}${url.search}`;
    let route = routes[key] ?? routes[url.pathname];
    if (typeof route === 'function') route = route(req, url, seen);
    const [status, body, headers = {}] = route || [404, {error: `no route ${key}`}];
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    const gzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    res.writeHead(status, {'Content-Type': 'application/json', ...(gzip ? {'Content-Encoding': 'gzip'} : {}), ...headers});
    res.end(gzip ? zlib.gzipSync(text) : text);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    seen,
    close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); }),
  };
}

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'wpdc-'));
}

function config(dir, entry, plugin, more = {}) {
  fs.writeFileSync(path.join(dir, 'entry.js'), entry);
  return {
    mode: 'none',
    context: dir,
    entry: './entry.js',
    target: 'node',
    output: {path: path.join(dir, 'dist'), filename: 'main.js', library: {type: 'commonjs2'}},
    plugins: [plugin],
    infrastructureLogging: {level: 'error'},
    ...more,
  };
}

// Builds and gives { stats, errors, warnings, exports } (exports when the build passed).
function build(cfg) {
  return new Promise((resolve, reject) => {
    const compiler = webpack(cfg);
    compiler.run((err, stats) => {
      if (err) return reject(err);
      compiler.close((closeErr) => {
        if (closeErr) return reject(closeErr);
        const info = stats.toJson({all: false, errors: true, warnings: true});
        const out = {stats, errors: info.errors.map((e) => e.message), warnings: info.warnings.map((w) => w.message)};
        if (!stats.hasErrors()) {
          const file = path.join(cfg.output.path, cfg.output.filename);
          delete require.cache[file];
          out.exports = require(file);
          out.text = fs.readFileSync(file, 'utf8');
        }
        resolve(out);
      });
    });
  });
}

module.exports = {standIn, tmp, config, build, plan, DatacirclePlugin, webpack};
