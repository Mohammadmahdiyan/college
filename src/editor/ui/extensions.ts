import type { AnyExtension } from '@tiptap/core'
import { ReactNodeViewRenderer } from '@tiptap/react'
import {
  EmojiNode,
  HonorificNode,
  CartesianPlane,
  GeometryFigure,
  MathBlock,
  MathInline,
  MiniNode,
  RawInline,
  SpecialBlock,
  createModelExtensions,
} from '../model/extensions.ts'
import { MathBlockView, MathInlineView } from './FormulaNodeView.tsx'
import { CartesianNodeView } from './CartesianNodeView.tsx'
import { GeometryNodeView } from './GeometryNodeView.tsx'
import { EmojiView, HonorificView, ImageView, MiniView, RawInlineView, SpecialBlockView } from './BlockNodeViews.tsx'
import Image from '@tiptap/extension-image'

/**
 * The model extensions plus their React node views. The model itself (schema, Markdown conversion) stays free of
 * React, so it can be tested without a browser.
 */
export function createEditorExtensions(): AnyExtension[] {
  return createModelExtensions().map((extension) => {
    if (extension.name === 'image') {
      const image = extension as typeof Image
      return image.extend({ addNodeView: () => ReactNodeViewRenderer(ImageView, { as: 'span' }) })
    }
    switch (extension.name) {
      case 'mathInline':
        return MathInline.extend({ addNodeView: () => ReactNodeViewRenderer(MathInlineView, { as: 'span' }) })
      case 'mathBlock':
        return MathBlock.extend({ addNodeView: () => ReactNodeViewRenderer(MathBlockView) })
      case 'specialBlock':
        return SpecialBlock.extend({ addNodeView: () => ReactNodeViewRenderer(SpecialBlockView) })
      case 'cartesianPlane':
        return CartesianPlane.extend({ addNodeView: () => ReactNodeViewRenderer(CartesianNodeView) })
      case 'geometryFigure':
        return GeometryFigure.extend({ addNodeView: () => ReactNodeViewRenderer(GeometryNodeView) })
      case 'rawInline':
        return RawInline.extend({ addNodeView: () => ReactNodeViewRenderer(RawInlineView, { as: 'span' }) })
      case 'honorific':
        return HonorificNode.extend({ addNodeView: () => ReactNodeViewRenderer(HonorificView, { as: 'span' }) })
      case 'emoji':
        return EmojiNode.extend({ addNodeView: () => ReactNodeViewRenderer(EmojiView, { as: 'span' }) })
      case 'mini':
        return MiniNode.extend({ addNodeView: () => ReactNodeViewRenderer(MiniView, { as: 'span' }) })
      default:
        return extension
    }
  })
}
