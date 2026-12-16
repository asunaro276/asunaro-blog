import { describe, expect, test } from 'bun:test'
import { resolveArticleTitle } from './resolveArticleTitle'

describe('resolveArticleTitle', () => {
  test('タイトルがあればそのまま返す', () => {
    expect(resolveArticleTitle('  記事タイトル  ')).toBe('記事タイトル')
  })

  test('タイトル欠落時は本文の最初のH1を使う', () => {
    expect(resolveArticleTitle(undefined, '導入\n\n# 見出しタイトル\n本文')).toBe('見出しタイトル')
  })

  test('H1もなければファイル名から補完する', () => {
    expect(
      resolveArticleTitle('', '本文のみ', '02Posts/dialy-and-poem-for-2026-07-22.md')
    ).toBe('dialy and poem for 2026 07 22')
  })

  test('何もなければ無題を返す', () => {
    expect(resolveArticleTitle(null, null, null)).toBe('無題')
  })
})
