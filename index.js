'use strict';
// Datacircle for webpack: datacircle: modules that hold Datacircle's API scores and prices,
// loaded from the open API when webpack builds or watches the app, with no key.
//
//   import best from "datacircle:best/email-finder?limit=5";
//   import plans from "datacircle:plans?api=email-finder&sort=price";
//   import provider from "datacircle:providers/bright-data?plans=best";
//   import apis from "datacircle:apis";
//
// The modules ride on webpack's own hooks for a scheme, as its data: and http: modules do.

const {API, NAME, SoftError, call} = require('./lib/api.js');

const PLUGIN = 'DatacirclePlugin';
const SCHEME = 'datacircle';
const PREFIX = `${SCHEME}:`;
const HOME = 'https://datacircle.dev';
const KNOWN = ['onError', 'fields', 'baseUrl'];
const MODULES = `${PREFIX}apis, ${PREFIX}best/<api slug>, ${PREFIX}plans?<search> and ${PREFIX}providers/<provider slug>`;
const KEYS = {
  apis: [],
  best: ['limit', 'fields'],
  plans: ['api', 'query', 'sort', 'limit', 'offset', 'fields'],
  providers: ['plans', 'fields'],
};

function fail(message) {
  throw new Error(`${NAME}: ${message}`);
}

// The options given to new DatacirclePlugin(), checked.
function options(given) {
  if (given !== undefined && (given === null || typeof given !== 'object' || Array.isArray(given))) {
    fail(`the options are an object, as new DatacirclePlugin({ fields: ["provider", "plan", "score"] }).`);
  }
  const o = {...(given || {})};
  for (const key of Object.keys(o)) {
    if (!KNOWN.includes(key)) fail(`unknown option "${key}". The options are: ${KNOWN.filter((k) => k !== 'baseUrl').join(', ')}.`);
  }
  o.baseUrl = String(o.baseUrl || API).replace(/\/+$/, '');
  o.onError = o.onError || 'throw';
  if (!['throw', 'warn'].includes(o.onError)) fail('onError is "throw" or "warn".');
  if (o.fields !== undefined && (!Array.isArray(o.fields) || !o.fields.length || o.fields.some((f) => typeof f !== 'string' || !f))) {
    fail('fields is a list of a plan\'s fields, as ["provider", "plan", "score", "perThousand", "page"].');
  }
  return o;
}

// What a module's request asks: its kind, its slug and its search.
function parse(rest) {
  const at = rest.indexOf('?');
  const path = at < 0 ? rest : rest.slice(0, at);
  const search = Object.fromEntries(new URLSearchParams(at < 0 ? '' : rest.slice(at + 1)));
  const [kind, slug, ...more] = path.split('/');
  const keys = Object.prototype.hasOwnProperty.call(KEYS, kind) ? KEYS[kind] : undefined;
  const withSlug = kind === 'best' || kind === 'providers';
  if (!keys || more.length || (withSlug ? !slug : slug !== undefined)) fail(`no module ${PREFIX}${rest}. The modules are ${MODULES}.`);
  for (const key of Object.keys(search)) {
    if (!keys.includes(key)) {
      fail(`${PREFIX}${rest} has "${key}". ${keys.length ? `${PREFIX}${kind} takes ${keys.join(', ')}` : `${PREFIX}${kind} takes no search`}.`);
    }
  }
  return {kind, slug: slug && decodeURIComponent(slug), search};
}

const query = (search, keys) => {
  const q = new URLSearchParams();
  for (const key of keys) if (search[key] !== undefined && search[key] !== '') q.set(key, search[key]);
  return String(q) ? `?${q}` : '';
};

// Each plan of each list cut to the fields asked, when some are.
function cut(lists, fields) {
  if (!fields) return lists;
  const plans = lists.flat();
  const known = new Set(plans.flatMap((p) => Object.keys(p)));
  const unknown = plans.length ? fields.filter((f) => !known.has(f)) : [];
  if (unknown.length) fail(`no plan has the field ${unknown.join(', ')}. A plan's fields: ${[...known].join(', ')}.`);
  return lists.map((list) => list.map((p) => Object.fromEntries(fields.filter((f) => f in p).map((f) => [f, p[f]]))));
}

// The module's data and the page on datacircle.dev it comes from.
async function load({kind, slug, search}, o) {
  const fields = search.fields ? search.fields.split(',').map((f) => f.trim()).filter(Boolean) : o.fields;
  if (kind === 'apis') {
    return {data: await call(o.baseUrl, '/apis'), source: HOME};
  }
  if (kind === 'best') {
    const found = await call(o.baseUrl, `/apis/${encodeURIComponent(slug)}/best${query(search, ['limit'])}`);
    return {data: {...found, plans: cut([found.plans], fields)[0]}, source: found.bestPage || found.sheetPage || HOME};
  }
  if (kind === 'plans') {
    const found = await call(o.baseUrl, `/plans${query(search, ['api', 'query', 'sort', 'limit', 'offset'])}`);
    return {data: {...found, plans: cut([found.plans], fields)[0]}, source: found.sheetPage || HOME};
  }
  const found = await call(o.baseUrl, `/providers/${encodeURIComponent(slug)}${query(search, ['plans'])}`);
  const withPlans = found.apis.filter((a) => Array.isArray(a.plans));
  const lists = cut(withPlans.map((a) => a.plans), fields);
  return {data: {...found, apis: found.apis.map((a) => (Array.isArray(a.plans) ? {...a, plans: lists[withPlans.indexOf(a)]} : a))}, source: HOME};
}

// What a module holds when the API didn't answer and onError is "warn": the same shape, empty.
function empty({kind, slug, search}) {
  if (kind === 'apis') return [];
  if (kind === 'best') return {api: null, slug, sheetPage: null, bestPage: null, total: 0, plans: []};
  if (kind === 'plans') return {total: 0, offset: Number(search.offset || 0), plans: []};
  return {provider: null, slug, website: null, apis: []};
}

const code = (data, source, error) =>
  `export const source = ${JSON.stringify(source)};\nexport const error = ${JSON.stringify(error)};\nexport default ${JSON.stringify(data)};\n`;

const ours = (resource) => typeof resource === 'string' && resource.startsWith(PREFIX);

class DatacirclePlugin {
  constructor(given) {
    this.options = options(given);
    // Each module's code, made once while this process runs: a rebuild in watch mode or webpack serve calls the API no more.
    this.made = new Map();
  }

  apply(compiler) {
    const {NormalModule} = compiler.webpack;
    compiler.hooks.compilation.tap(PLUGIN, (compilation, {normalModuleFactory}) => {
      normalModuleFactory.hooks.resolveForScheme.for(SCHEME).tap(PLUGIN, (resourceData, resolveData) => {
        const at = resourceData.resource.indexOf('?');
        resourceData.path = at < 0 ? resourceData.resource : resourceData.resource.slice(0, at);
        resourceData.query = at < 0 ? '' : resourceData.resource.slice(at);
        resourceData.fragment = '';
        resourceData.data.mimetype = 'text/javascript';
        if (resourceData.context === undefined) resourceData.context = resolveData.context;
      });
      const hooks = NormalModule.getCompilationHooks(compilation);
      hooks.readResource.for(SCHEME).tapPromise(PLUGIN, (loaderContext) =>
        this.read(loaderContext.resource, (message) => loaderContext.emitWarning(new Error(message))));
      // A module kept by webpack's cache (its filesystem cache across builds) is made again by each new process,
      // so a build never ships the data of an older one.
      hooks.needBuild.tap(PLUGIN, (module) => {
        if (ours(module.resource) && !this.made.has(module.resource)) return true;
      });
    });
  }

  read(resource, warn) {
    let made = this.made.get(resource);
    if (!made) {
      made = this.make(resource, warn);
      this.made.set(resource, made);
      made.catch(() => this.made.delete(resource));
    }
    return made.then(({text}) => text);
  }

  async make(resource, warn) {
    const asked = parse(resource.slice(PREFIX.length));
    try {
      const {data, source} = await load(asked, this.options);
      return {text: code(data, source, null)};
    } catch (e) {
      if (!(e instanceof SoftError) || this.options.onError !== 'warn') throw e;
      // An empty module is never kept: the next build or rebuild calls the API again.
      Promise.resolve().then(() => this.made.delete(resource));
      warn(e.message);
      return {text: code(empty(asked), HOME, e.message)};
    }
  }
}

module.exports = DatacirclePlugin;
module.exports.DatacirclePlugin = DatacirclePlugin;
module.exports.default = DatacirclePlugin;
