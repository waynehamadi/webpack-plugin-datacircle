'use strict';
// Calls to Datacircle's open API, which needs no key.
// Each answer is kept 10 minutes, so a build calls each address once,
// even when several compilers (a client and a server build) import a module.

const {name: NAME, version: VERSION} = require('../package.json');

const API = 'https://api.datacircle.dev/v1';
const KEEP_MS = 10 * 60 * 1000;
const AT_ONCE = 4;

// A call the API refused (a 4xx) is the app's mistake and always stops the build.
// A call that failed (no answer, a 5xx, a 429 after three waits) is soft: onError: "warn" builds on without it.
class SoftError extends Error {}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const kept = new Map();
let running = 0;
const waiting = [];

async function slot(fn) {
  if (running >= AT_ONCE) await new Promise((resolve) => waiting.push(resolve));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    const next = waiting.shift();
    if (next) next();
  }
}

// Node's fetch asks for gzip, br and zstd by itself and unpacks the answer.
async function fetchJson(url) {
  for (let attempt = 1; ; attempt++) {
    let res;
    try {
      res = await fetch(url, {headers: {Accept: 'application/json', 'User-Agent': `${NAME}/${VERSION}`}});
    } catch (e) {
      if (attempt < 3) { await sleep(2000 * attempt); continue; }
      throw new SoftError(`${NAME}: GET ${url} failed: ${(e.cause && e.cause.message) || e.message}`);
    }
    if (res.status === 429 && attempt < 4) {
      const wait = Number(res.headers.get('retry-after'));
      await sleep(1000 * Math.min(Number.isFinite(wait) && wait > 0 ? wait : 5, 65));
      continue;
    }
    if (res.status >= 500 && attempt < 3) { await sleep(2000 * attempt); continue; }
    const body = await res.text();
    let json;
    try { json = JSON.parse(body); } catch { json = undefined; }
    if (res.ok && json !== undefined) return json;
    const words = (json && json.error) || body.slice(0, 200);
    const Err = res.status >= 400 && res.status < 500 && res.status !== 429 ? Error : SoftError;
    throw new Err(`${NAME}: GET ${url} answered ${res.status}: ${words}`);
  }
}

// GET base + path, from what was kept when it is under 10 minutes old.
function call(base, path) {
  const url = base + path;
  const hit = kept.get(url);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.answer;
  const answer = slot(() => fetchJson(url));
  kept.set(url, {at: Date.now(), answer});
  answer.catch(() => kept.delete(url));
  return answer;
}

module.exports = {API, NAME, VERSION, SoftError, call, _kept: kept};
