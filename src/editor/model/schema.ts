import { getSchema } from '@tiptap/core'
import type { Schema } from '@tiptap/pm/model'
import { createModelExtensions } from './extensions.ts'

let cached: Schema | null = null

/**
 * The schema of the editor document. It is built from the model extensions only (no React node views), so it can be
 * used by Markdown conversion in tests and in the browser alike.
 */
export function createEditorSchema(): Schema {
  cached ??= getSchema(createModelExtensions())
  return cached
}
