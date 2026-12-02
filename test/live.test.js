'use strict';
// Each module on the live API: DATACIRCLE_LIVE=1 node --test test/live.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const {tmp, config, build, DatacirclePlugin} = require('./helpers.js');

test('the four modules and a refusal, live', {skip: !process.env.DATACIRCLE_LIVE}, async () => {
  const out = await build(config(tmp(), [
    'export {default as best, source as bestSource} from "datacircle:best/email-finder?limit=3&fields=rank,provider,plan,score,perThousand,page";',
    'export {default as plans} from "datacircle:plans?api=email-finder&sort=price&limit=2&fields=provider,plan,perThousand";',
    'export {default as provider} from "datacircle:providers/bright-data?plans=best&fields=plan,score";',
    'export {default as apis} from "datacircle:apis";',
  ].join('\n'), new DatacirclePlugin()));
  assert.deepEqual(out.errors, []);
  const {best, bestSource, plans, provider, apis} = out.exports;
  assert.equal(best.slug, 'email-finder');
  assert.equal(best.plans.length, 3);
  assert.deepEqual(Object.keys(best.plans[0]), ['rank', 'provider', 'plan', 'score', 'perThousand', 'page']);
  assert.equal(bestSource, 'https://datacircle.dev/best-email-finder-api');
  assert.equal(plans.plans.length, 2);
  assert.ok(plans.plans[0].perThousand <= plans.plans[1].perThousand);
  assert.equal(provider.slug, 'bright-data');
  assert.ok(provider.apis.every((a) => a.plans.length <= 1));
  assert.ok(apis.length > 100 && apis.some((a) => a.slug === 'email-finder'));
  console.log(`best: ${best.plans.map((p) => `${p.rank}. ${p.provider} ${p.plan} ${p.score}`).join('; ')}`);
  console.log(`cheapest: ${plans.plans.map((p) => `${p.provider} ${p.plan} $${p.perThousand}`).join('; ')}`);
  console.log(`Bright Data on ${provider.apis.length} APIs; ${apis.length} APIs`);

  const refused = await build(config(tmp(), 'export {default} from "datacircle:best/no-such-api";\n', new DatacirclePlugin()));
  assert.equal(refused.errors.length, 1);
  assert.match(refused.errors[0], /answered 404: /);
  console.log(`refused: ${refused.errors[0].split('\n').find((l) => l.includes('answered'))}`);
});
