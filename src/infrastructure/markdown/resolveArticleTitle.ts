/**
 * 記事タイトルの解決
 * R2ローダーはparseData（スキーマ検証）を通さないため、
 * frontmatterにtitleがない記事はundefinedのまま届き、
 * ホームのFEATUREDや記事ページでタイトルが空表示になる。
 * 本文の最初のH1見出し→ファイル名→「無題」の順に補完する。
 */
export function resolveArticleTitle(
  title: unknown,
  body?: string | null,
  key?: string | null
): string {
  if (typeof title === 'string' && title.trim() !== '') {
    return title.trim()
  }
  if (typeof title === 'number') {
    return String(title)
  }

  const heading = body?.match(/^#\s+(.+?)\s*$/m)?.[1]?.trim()
  if (heading) {
    return heading
  }

  if (key) {
    const filename = key.split('/').pop()?.replace(/\.md$/i, '') ?? ''
    const humanized = filename.replace(/[-_]+/g, ' ').trim()
    if (humanized !== '') {
      return humanized
    }
  }

  return '無題'
}
