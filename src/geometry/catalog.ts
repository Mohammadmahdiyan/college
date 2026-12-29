/**
 * The shape library shown in the «شکل هندسی» picker: what every entry draws, and
 * which pre-seeded (but fully editable) elements constructions start with.
 * All coordinates live in the fixed figure viewBox (240 × 170).
 */
import {
  createGeometryFigure,
  newElementId,
  type BaseShapeKind,
  type GeometryElement,
  type GeometryFigureData,
  type LineDash,
  type ArrowStyle,
  type MarkKind,
} from './model.ts'

export type GeometryCategory = '2d' | '3d' | 'lines'
export const CATEGORY_LABELS: Record<GeometryCategory, string> = {
  '2d': 'دوبعدی',
  '3d': 'سه‌بعدی',
  lines: 'خطوط و اجزای هندسی',
}

const line = (
  x1: number, y1: number, x2: number, y2: number,
  props: { dash?: LineDash; arrow?: ArrowStyle; strokeWidth?: number } = {},
): GeometryElement => ({
  id: newElementId('line'),
  type: 'line',
  x1, y1, x2, y2,
  color: 'auto',
  strokeWidth: props.strokeWidth ?? 2,
  dash: props.dash ?? 'solid',
  arrow: props.arrow ?? 'none',
})

const mark = (mark: MarkKind, x: number, y: number, rotation: number, size = 20): GeometryElement => ({
  id: newElementId('mark'),
  type: 'mark',
  mark,
  x, y,
  rotation,
  size,
  color: 'auto',
})

export interface ShapeCatalogEntry {
  key: string
  label: string
  category: GeometryCategory
  base: BaseShapeKind
  seeds?: () => GeometryElement[]
}

export const SHAPE_CATALOG: readonly ShapeCatalogEntry[] = [
  // ── دوبعدی
  { key: 'square', label: 'مربع', category: '2d', base: 'square' },
  { key: 'rectangle', label: 'مستطیل', category: '2d', base: 'rectangle' },
  { key: 'triangle-equilateral', label: 'مثلث متساوی‌الاضلاع', category: '2d', base: 'triangle-equilateral' },
  { key: 'triangle-isosceles', label: 'مثلث متساوی‌الساقین', category: '2d', base: 'triangle-isosceles' },
  { key: 'triangle-right', label: 'مثلث قائم‌الزاویه', category: '2d', base: 'triangle-right' },
  { key: 'triangle-scalene', label: 'مثلث مختلف‌الاضلاع', category: '2d', base: 'triangle-scalene' },
  { key: 'parallelogram', label: 'متوازی‌الاضلاع', category: '2d', base: 'parallelogram' },
  { key: 'rhombus', label: 'لوزی', category: '2d', base: 'rhombus' },
  { key: 'trapezoid', label: 'ذوزنقه', category: '2d', base: 'trapezoid' },
  { key: 'circle', label: 'دایره', category: '2d', base: 'circle' },
  { key: 'semicircle', label: 'نیم‌دایره', category: '2d', base: 'semicircle' },
  { key: 'polygon', label: 'چندضلعی منتظم', category: '2d', base: 'polygon' },
  // ── سه‌بعدی
  { key: 'cube', label: 'مکعب', category: '3d', base: 'cube' },
  { key: 'cuboid', label: 'مکعب‌مستطیل', category: '3d', base: 'cuboid' },
  { key: 'sphere', label: 'کره', category: '3d', base: 'sphere' },
  { key: 'cylinder', label: 'استوانه', category: '3d', base: 'cylinder' },
  { key: 'cone', label: 'مخروط', category: '3d', base: 'cone' },
  { key: 'prism', label: 'منشور (سه‌پهلو)', category: '3d', base: 'prism' },
  { key: 'pyramid', label: 'هرم (چهارپهلو)', category: '3d', base: 'pyramid' },
  // ── خطوط و اجزای هندسی (هرکدام یک ساخت آمادهٔ قابل‌ویرایش)
  {
    key: 'line-straight', label: 'خط راست', category: 'lines', base: 'blank',
    seeds: () => [line(28, 118, 212, 52, { arrow: 'both' })],
  },
  {
    key: 'line-segment', label: 'پاره‌خط', category: 'lines', base: 'blank',
    seeds: () => [line(45, 95, 195, 95), mark('point', 45, 95, 0, 14), mark('point', 195, 95, 0, 14)],
  },
  {
    key: 'line-ray', label: 'نیم‌خط', category: 'lines', base: 'blank',
    seeds: () => [line(45, 112, 196, 58, { arrow: 'end' }), mark('point', 45, 112, 0, 14)],
  },
  {
    key: 'parallel-lines', label: 'خط‌های موازی', category: 'lines', base: 'blank',
    seeds: () => [
      line(28, 58, 212, 58, { arrow: 'both' }),
      line(28, 116, 212, 116, { arrow: 'both' }),
      mark('parallel', 120, 58, 0, 12),
      mark('parallel', 120, 116, 0, 12),
    ],
  },
  {
    key: 'perpendicular-lines', label: 'خط‌های عمود', category: 'lines', base: 'blank',
    seeds: () => [
      line(28, 100, 212, 100, { arrow: 'both' }),
      line(120, 18, 120, 152, { arrow: 'both' }),
      mark('rightAngle', 120, 100, 0, 11),
    ],
  },
  {
    key: 'diameter', label: 'قطر', category: 'lines', base: 'circle',
    seeds: () => [
      line(76, 129, 164, 41),
      mark('point', 120, 85, 0, 13),
      mark('point', 76, 129, 0, 13),
      mark('point', 164, 41, 0, 13),
    ],
  },
  {
    key: 'radius', label: 'شعاع', category: 'lines', base: 'circle',
    seeds: () => [
      line(120, 85, 164, 41),
      mark('point', 120, 85, 0, 13),
      mark('point', 164, 41, 0, 13),
    ],
  },
  {
    key: 'hypotenuse', label: 'وتر (مثلث قائم‌الزاویه)', category: 'lines', base: 'triangle-right',
    seeds: () => [mark('rightAngle', 58, 152, 0, 16)],
  },
  {
    key: 'altitude', label: 'ارتفاع', category: 'lines', base: 'triangle-scalene',
    seeds: () => [
      line(92, 18, 92, 150, { dash: 'dashed' }),
      mark('rightAngle', 92, 150, 0, 15),
    ],
  },
  {
    key: 'angle-bisector', label: 'نیمساز زاویه', category: 'lines', base: 'angle',
    seeds: () => [
      line(55, 135, 193, 90, { dash: 'dashed' }),
      mark('angleArc', 55, 135, 0, 46),
    ],
  },
  {
    key: 'perpendicular-bisector', label: 'عمودمنصف', category: 'lines', base: 'blank',
    seeds: () => [
      line(42, 96, 198, 96),
      mark('point', 42, 96, 0, 13),
      mark('point', 198, 96, 0, 13),
      line(120, 24, 120, 156, { dash: 'dashed' }),
      mark('rightAngle', 120, 96, 0, 12),
      mark('tick', 81, 96, 90, 13),
      mark('tick', 159, 96, 90, 13),
    ],
  },
] as const

export function createFigureFromCatalog(entry: ShapeCatalogEntry): GeometryFigureData {
  const figure = createGeometryFigure(entry.base)
  if (entry.seeds) figure.elements = entry.seeds()
  return figure
}
