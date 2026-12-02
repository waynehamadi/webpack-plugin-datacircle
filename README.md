# Datacircle for webpack

Find the best GTM APIs. We benchmark all the GTM APIs and we put the results on our website. See the results on [datacircle.dev](https://datacircle.dev).

This webpack plugin gives you our results as modules to import. The plugin loads our results from our open API at https://api.datacircle.dev/v1 when webpack builds or serves your app. You need no key and no account.

| Module | Call |
| --- | --- |
| `datacircle:best/{slug}` | `GET /apis/{slug}/best` |
| `datacircle:plans` | `GET /plans` |
| `datacircle:providers/{slug}` | `GET /providers/{slug}` |
| `datacircle:apis` | `GET /apis` |

## Install

You need webpack 5.61 or newer, on Node 18 or newer.

```bash
npm install -D @datacircle/webpack-plugin
```

Add the plugin in your webpack config. In `webpack.config.js`:

```js
const DatacirclePlugin = require("@datacircle/webpack-plugin");

module.exports = {
  entry: "./src/index.js",
  plugins: [new DatacirclePlugin()],
};
```

Or in `webpack.config.mjs`:

```js
import DatacirclePlugin from "@datacircle/webpack-plugin";

export default {
  entry: "./src/index.js",
  plugins: [new DatacirclePlugin()],
};
```

## Modules

Import a module in any file webpack builds. In a React component:

```jsx
import best, { source } from "datacircle:best/email-finder?limit=5&fields=rank,provider,plan,score,page";

export function BestEmailFinders() {
  return (
    <figure>
      <ol>
        {best.plans.map((p) => (
          <li key={p.rank}>
            <a href={p.page}>{p.provider} {p.plan}</a>: {p.score}/100
          </li>
        ))}
      </ol>
      <figcaption>Scores from <a href={source}>Datacircle</a></figcaption>
    </figure>
  );
}
```

- **best/{slug}** gives one API's plans, best first, by our score out of 100. The slug of an API is like `email-finder`. Add `limit`, from 1 to 50 plans. Leave out `limit` and you get 10.
- **plans** searches the plans. Add `api` (a slug), `query` (words from the provider name or the plan name), `sort` (`score`, `provider` or `price`), `limit` (1 to 50) and `offset`. Example: `datacircle:plans?api=email-finder&sort=price&limit=10`.
- **providers/{slug}** gives one provider's rank and plans on each API the provider sells. The slug of a provider is like `bright-data`. Add `plans=best` for the best plan on each API, or `plans=none` for no plans.
- **apis** gives every API on our sheet, with the best plan for each. Pass the `slug` of an API to `best/{slug}` or to `plans?api=`.

Each module exports `source`, the page on datacircle.dev the data comes from. The data is under CC BY 4.0. Link `source` where you show the data.

In CommonJS, the data is the `default` key: `const { default: apis } = require("datacircle:apis")`.

## Fields

Each plan comes with `provider`, `plan`, `rank`, `score` and `perThousand`, the price of 1,000 results in dollars. The `page` field links the plan's page on datacircle.dev. A plan with several calls has one row per call. The rows share one `page` link. In `best`, each row has a separate `rank`. The [spec](https://api.datacircle.dev/v1/openapi.json) lists every field.

A plan has about 80 fields. Your bundle holds all 80. Set `fields` in a module to keep only the fields on screen:

```js
import cheapest from "datacircle:plans?api=email-finder&sort=price&fields=provider,plan,perThousand,page";
```

Or set `fields` for every module in the plugin:

```js
new DatacirclePlugin({ fields: ["provider", "plan", "score", "perThousand", "page"] })
```

A provider's module holds the provider's plans on each API. Give a provider's module `fields` too.

## TypeScript

Add the client types to your `tsconfig.json`:

```json
{
  "compilerOptions": {
    "types": ["@datacircle/webpack-plugin/client"]
  }
}
```

Or add `/// <reference types="@datacircle/webpack-plugin/client" />` to a `.d.ts` file of your app. The package includes types for the plugin itself. Use them to write your webpack config in TypeScript.

## Fresh data

The plugin calls the API each time you run webpack. In watch mode and with `webpack serve`, the plugin calls the API once for each module. Saving a file rebuilds your code with no new API call. Restart webpack to load new data.

With `cache: { type: "filesystem" }`, each new run of webpack calls the API too. Each build gets the latest data. To update your site, build again, for example once a day in your CI.

## Errors

The plugin stops the build on a refused call and shows the API's own words, like `sort must be one of: score, provider, price`. The plugin also stops the build on an unknown API, provider or module.

With no answer from the API, the plugin stops the build. With `new DatacirclePlugin({ onError: "warn" })`, the build goes on with a warning. Each module without data is empty. The module's `error` export holds the reason.

The API takes 60 calls a minute from one address. The plugin makes each call once a build, at most 4 at a time. After a 429, the plugin waits and calls again.

## Rspack

The plugin works on webpack alone. The plugin needs a webpack hook. Rspack has no such hook for now.

## Links

- Website: https://datacircle.dev
- API: https://api.datacircle.dev/v1
- Spec: https://api.datacircle.dev/v1/openapi.json

MIT License.
