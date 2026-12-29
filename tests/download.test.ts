import { describe, expect, it } from 'vitest'
import {
  MAX_ENTRY_BYTES,
  fileNameFromUrl,
  sanitizeFileName,
  uniqueFileNames,
  zipNameFor,
} from '../src/lib/download.ts'

describe('sanitizeFileName', () => {
  it('strips illegal path and control characters', () => {
    expect(sanitizeFileName('a/b\\c:d*e?f"g<h>i|j')).toBe('a_b_c_d_e_f_g_h_i_j')
    expect(sanitizeFileName('a\u0001b')).toBe('a_b')
    expect(sanitizeFileName('x\u007fy')).toBe('x_y')
  })

  it('trims trailing dots and spaces (Windows rules) and collapses whitespace', () => {
    expect(sanitizeFileName('hello  world.jpg ')).toBe('hello world.jpg')
    expect(sanitizeFileName('name….')).toBe('name…')
    expect(sanitizeFileName('….')).toBe('…')
    expect(sanitizeFileName('   ')).toBe('')
  })

  it('keeps Persian names', () => {
    expect(sanitizeFileName('عکس شماره ۱.jpg')).toBe('عکس شماره ۱.jpg')
  })

  it('caps the length at 120 characters and keeps the extension', () => {
    const long = `${'a'.repeat(200)}.png`
    const result = sanitizeFileName(long)
    expect(result.length).toBeLessThanOrEqual(120)
    expect(result.endsWith('.png')).toBe(true)
  })
})

describe('fileNameFromUrl', () => {
  it('takes the percent-decoded basename and drops query and hash', () => {
    expect(fileNameFromUrl('/content-media/intro/%D8%B9%DA%A9%D8%B3.jpg?dl=1#x')).toBe('عکس.jpg')
    expect(fileNameFromUrl('https://cdn.example.com/a/b%20c.png')).toBe('b c.png')
  })

  it('falls back when there is no usable name or the encoding is broken', () => {
    expect(fileNameFromUrl('https://cdn.example.com/', 'fallback')).toBe('fallback')
    expect(fileNameFromUrl('https://cdn.example.com/%E0%A4%A', 'fallback')).toBe('fallback')
    expect(fileNameFromUrl('', 'fallback')).toBe('fallback')
  })

  it('never lets a name keep path traversal segments', () => {
    expect(fileNameFromUrl('/a/../../etc/passwd')).toBe('passwd')
    expect(fileNameFromUrl('..\\..\\evil.jpg')).toBe('evil.jpg')
  })
})

describe('uniqueFileNames', () => {
  it('deduplicates case-insensitively before the extension', () => {
    expect(uniqueFileNames(['a.jpg', 'A.jpg', 'a.JPG', 'b.jpg'])).toEqual(['a.jpg', 'A-2.jpg', 'a-3.JPG', 'b.jpg'])
  })

  it('handles names without an extension and dotfile-like names', () => {
    expect(uniqueFileNames(['photo', 'photo'])).toEqual(['photo', 'photo-2'])
    expect(uniqueFileNames(['.png', '.png'])).toEqual(['.png', '.png-2'])
  })
})

describe('zipNameFor', () => {
  it('appends .zip to a sanitised base and strips an existing .zip', () => {
    expect(zipNameFor('Intro-gallery')).toBe('Intro-gallery.zip')
    expect(zipNameFor('گزارش فصل.zip')).toBe('گزارش فصل.zip')
    expect(zipNameFor('a/b:c')).toBe('a_b_c.zip')
  })

  it('falls back to gallery.zip', () => {
    expect(zipNameFor('')).toBe('gallery.zip')
    expect(zipNameFor('….')).toBe('gallery.zip')
  })
})

describe('size cap', () => {
  it('keeps the 64 MB per-entry cap documented', () => {
    expect(MAX_ENTRY_BYTES).toBe(64 * 1024 * 1024)
  })
})
