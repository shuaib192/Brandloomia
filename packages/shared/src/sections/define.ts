import type { z } from 'zod';
import type { FeatureKey } from '../plans.js';

export interface SectionDefinition<T extends string = string, S extends z.ZodType = z.ZodType> {
  type: T;
  label: string;
  description: string;
  /** Section data, independent of the template (SITE-BUILDER.md#section-types). */
  schema: S;
  /** Starter content for a newly added section; must pass `schema`. */
  defaults: z.input<S>;
  /** Plan feature the section needs, e.g. 'ecommerce' for product-grid. */
  requiresFeature?: FeatureKey;
}

export function defineSection<T extends string, S extends z.ZodType>(def: SectionDefinition<T, S>): SectionDefinition<T, S> {
  return def;
}
