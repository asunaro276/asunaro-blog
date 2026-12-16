import { describe, expect, test } from 'bun:test'
import {
  parseArticleDate,
  extractDateFromFilename,
  isSupportedArticleDate,
} from './parseArticleDate'

describe('parseArticleDate', () => {
  test('Dateオブジェクトはそのまま返す', () => {
    const date = new Date('2026-07-22T00:00:00Z')
    expect(parseArticleDate(date)).toBe(date)
  })

  test('各種文字列形式を解釈できる', () => {
    for (const value of [
      '2026-07-22',
      '2026/7/22',
      '2026.7.22',
      '2026年7月22日',
      '20260722',
      '2026-07-22T10:00:00+09:00',
    ]) {
      const date = parseArticleDate(value)
      expect(date?.getUTCFullYear()).toBe(2026)
      expect(date?.getUTCMonth()).toBe(6)
      expect(date?.getUTCDate()).toBe(22)
    }
  })

  test('数値のYYYYMMDDを解釈できる', () => {
    const date = parseArticleDate(20260722)
    expect(date?.toISOString()).toBe('2026-07-22T00:00:00.000Z')
  })

  test('欠落・不正な値はundefined（1970年にしない）', () => {
    for (const value of [undefined, null, '', 'not-a-date', '2026-02-30', 0, 12345, {}]) {
      expect(parseArticleDate(value)).toBeUndefined()
    }
  })
})

describe('extractDateFromFilename', () => {
  test('ファイル名から日付を取り出せる', () => {
    const date = extractDateFromFilename('02Posts/dialy-and-poem-for-2026-07-22.md')
    expect(date?.toISOString()).toBe('2026-07-22T00:00:00.000Z')
  })

  test('日付がないファイル名はundefined', () => {
    expect(extractDateFromFilename('02Posts/hello.md')).toBeUndefined()
  })
})

describe('isSupportedArticleDate', () => {
  test('2023年〜今年は有効、1970年や未来は無効', () => {
    expect(isSupportedArticleDate(new Date('2026-07-22T00:00:00Z'))).toBe(true)
    expect(isSupportedArticleDate(new Date(0))).toBe(false)
    expect(
      isSupportedArticleDate(new Date(`${new Date().getFullYear() + 1}-01-01T00:00:00Z`))
    ).toBe(false)
  })
})
