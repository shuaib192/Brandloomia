import { z } from 'zod';

// PATCH bodies built from a create schema. Zod 4's `.partial()` keeps `.default()`s, so a
// PATCH with one field would silently reset every defaulted field. This drops the defaults
// so a missing key means "leave it as it is".

type WithoutDefault<T> = T extends z.ZodDefault<infer Inner> ? Inner : T;
export type PatchShape<S extends z.ZodRawShape> = { [K in keyof S]: z.ZodOptional<WithoutDefault<S[K]>> };

export function patchShape<S extends z.ZodRawShape>(shape: S): PatchShape<S> {
  const out: Record<string, z.ZodType> = {};
  for (const [key, field] of Object.entries(shape) as [string, z.ZodType][]) {
    out[key] = (field instanceof z.ZodDefault ? (field.unwrap() as z.ZodType) : field).optional();
  }
  return out as PatchShape<S>;
}

/** `create` as a PATCH body: every field optional, no defaults, at least one field sent. */
export function patchOf<S extends z.ZodRawShape>(create: z.ZodObject<S>) {
  return z.object(patchShape(create.shape)).refine((v) => Object.keys(v).length > 0, 'Nothing to update');
}
