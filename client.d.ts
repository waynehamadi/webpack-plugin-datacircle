// The datacircle: modules' types. Add to a tsconfig's "types": ["@datacircle/webpack-plugin/client"],
// or write /// <reference types="@datacircle/webpack-plugin/client" /> in a .d.ts of the app.

declare module 'datacircle:apis' {
  const apis: import('./types').Api[];
  export default apis;
  /** The page on datacircle.dev to link where you show the data. */
  export const source: string;
  /** Why the module is empty, with onError: "warn", else null. */
  export const error: string | null;
}

declare module 'datacircle:best/*' {
  const best: import('./types').Best;
  export default best;
  export const source: string;
  export const error: string | null;
}

declare module 'datacircle:plans*' {
  const plans: import('./types').Plans;
  export default plans;
  export const source: string;
  export const error: string | null;
}

declare module 'datacircle:providers/*' {
  const provider: import('./types').Provider;
  export default provider;
  export const source: string;
  export const error: string | null;
}
