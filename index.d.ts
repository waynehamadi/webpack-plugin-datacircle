import type {Compiler} from 'webpack';
import type * as Data from './types';

declare class DatacirclePlugin {
  constructor(options?: DatacirclePlugin.DatacircleOptions);
  apply(compiler: Compiler): void;
}

declare namespace DatacirclePlugin {
  export interface DatacircleOptions {
    /** "throw" (the default) stops the build when the API doesn't answer. "warn" builds on, each module empty. */
    onError?: 'throw' | 'warn';
    /** Keep only these fields of each plan, as ["provider", "plan", "score", "perThousand", "page"]. */
    fields?: string[];
  }

  export type Plan = Data.Plan;
  export type Api = Data.Api;
  export type Best = Data.Best;
  export type Plans = Data.Plans;
  export type Provider = Data.Provider;

  /** The same plugin, for import { DatacirclePlugin } from "@datacircle/webpack-plugin". */
  export const DatacirclePlugin: typeof Plugin;
}

declare const Plugin: typeof DatacirclePlugin;

export = DatacirclePlugin;
