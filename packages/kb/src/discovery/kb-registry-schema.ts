import { z } from 'zod';

import { repoSchema } from '../config/config-schema.ts';

/** Schema for a single KB entry as written in `kb.yaml`. */
export const kbRegistryFileEntrySchema = z.object({
  path: z.string().min(1),
  description: z.string().optional(),
  in_default_scope: z.boolean().optional(),
  readonly: z.boolean().optional(),
  repo: repoSchema.optional(),
});

/** Schema for the full `kb.yaml` file. */
export const kbRegistryFileSchema = z.object({
  default_kb: z.string().min(1).optional(),
  feedback_kb: z.string().min(1).optional(),
  kbs: z.record(z.string(), kbRegistryFileEntrySchema).optional(),
});

/** Schema for a KB entry in the user-local `kb.local.yaml`, whose fields override a user-global entry one by one. */
export const kbRegistryLocalFileEntrySchema = kbRegistryFileEntrySchema.partial();

/** Schema for the user-local `kb.local.yaml` file, which can also drop user-global entries. */
export const kbRegistryLocalFileSchema = z.object({
  default_kb: z.string().min(1).optional(),
  drop: z.array(z.string().min(1)).optional(),
  feedback_kb: z.string().min(1).optional(),
  kbs: z.record(z.string(), kbRegistryLocalFileEntrySchema).optional(),
});

export type KbRegistryFileEntry = z.infer<typeof kbRegistryFileEntrySchema>;

export type KbRegistryFile = z.infer<typeof kbRegistryFileSchema>;

export type KbRegistryLocalFileEntry = z.infer<typeof kbRegistryLocalFileEntrySchema>;

export type KbRegistryLocalFile = z.infer<typeof kbRegistryLocalFileSchema>;
