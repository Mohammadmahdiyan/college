import type { MathJax3Config } from 'better-react-mathjax'
import { mathJaxFontUrl } from './mathAssets'

/** TeX extensions needed for university math, statistics, physics, logic and computer science notes. */
export const mathJaxConfig: MathJax3Config = {
  // No `loader.load`: the full build already contains these packages, so nothing has to be fetched later.
  tex: {
    packages: {
      '[+]': [
        'ams',
        'physics',
        'cancel',
        'mhchem',
        'braket',
        'boldsymbol',
        'color',
        'mathtools',
        'bbox',
        'unicode',
        'noerrors',
        'noundefined',
      ],
    },
    inlineMath: [['\\(', '\\)']],
    displayMath: [['\\[', '\\]']],
    processEscapes: true,
    tags: 'ams',
    macros: {
      R: '\\mathbb{R}',
      N: '\\mathbb{N}',
      Z: '\\mathbb{Z}',
      Q: '\\mathbb{Q}',
      C: '\\mathbb{C}',
      E: '\\operatorname{E}',
      Var: '\\operatorname{Var}',
      Cov: '\\operatorname{Cov}',
      sgn: '\\operatorname{sgn}',
    },
  },
  chtml: { scale: 1.05, displayAlign: 'center', fontURL: mathJaxFontUrl },
  options: { enableMenu: false },
}

export { mathJaxSrc } from './mathAssets'
