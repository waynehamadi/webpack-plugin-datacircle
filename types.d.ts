// The data each datacircle: module holds. The spec lists every field: https://api.datacircle.dev/v1/openapi.json

/** One plan of one API, as the API gives it. The spec lists every field: https://api.datacircle.dev/v1/openapi.json */
export interface Plan {
  provider: string;
  api: string;
  plan: string;
  /** Our score out of 100, null when we haven't tested the plan. */
  score: number | null;
  /** The plan's rank on its API, best first. */
  rank?: number | null;
  /** The price of 1,000 results, in dollars. */
  perThousand: number | null;
  /** The plan's page on datacircle.dev. */
  page: string;
  website: string | null;
  pricingPage: string | null;
  docs: string | null;
  /** The price of the plan, in its currency. */
  pay: number | null;
  currency: string | null;
  [field: string]: unknown;
}

export interface Api {
  api: string;
  slug: string;
  plans: number;
  providers: number;
  sheetPage: string;
  bestPage: string | null;
  best: {provider: string; plan: string; score: number | null; perThousand: number | null} | null;
}

export interface Best {
  api: string | null;
  slug: string;
  sheetPage: string | null;
  bestPage: string | null;
  total: number;
  plans: Plan[];
}

export interface Plans {
  total: number;
  offset: number;
  sheetPage?: string | null;
  bestPage?: string | null;
  plans: Plan[];
}

export interface Provider {
  provider: string | null;
  slug: string;
  website: string | null;
  /** Each API the provider sells. plans is left out with ?plans=none. */
  apis: {api: string; slug: string; rank: number | null; planCount: number; sheetPage: string; bestPage: string | null; plans?: Plan[]}[];
}
