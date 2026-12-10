import type { MathJax3Config } from 'better-react-mathjax'

/** TeX extensions needed for university math, statistics, physics, logic and computer science notes. */
export const mathJaxConfig: MathJax3Config = {
  loader: {
    load: [
      '[tex]/ams',
      '[tex]/physics',
      '[tex]/cancel',
      '[tex]/mhchem',
      '[tex]/braket',
      '[tex]/boldsymbol',
      '[tex]/color',
      '[tex]/mathtools',
      '[tex]/bbox',
      '[tex]/unicode',
      '[tex]/noerrors',
      '[tex]/noundefined',
    ],
  },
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
  chtml: { scale: 1.05, displayAlign: 'center' },
  options: { enableMenu: false },
}

export const mathJaxSrc = 'https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-chtml.js'
