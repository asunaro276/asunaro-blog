import { YearMonth } from '../../domain/models/article/yearmonth/YearMonth'

/**
 * frontmatterの日付をDateに正規化する。
 *
 * R2ローダーはparseData（スキーマのz.coerce.date()）を通さないため、
 * publishedAtは記事ごとに型も形式もバラバラなまま届く:
 * - Dateオブジェクト（YAMLが日付として解釈した場合）
 * - "2026-07-22" / "2026/7/22" / "2026.7.22" / "2026年7月22日" などの文字列
 * - 20260722 のような数値（YYYYMMDD）
 * - 欠落（undefined）や解釈できない文字列
 *
 * 解釈できない場合はundefinedを返す。呼び出し側で警告付きで
 * スキップ／補完すること（new Date(0)等で1970年にしない）。
 */
export function parseArticleDate(value: unknown): Date | undefined {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value
  }

  if (typeof value === 'number') {
    // 20260722 形式（YYYYMMDD）
    if (/^\d{8}$/.test(String(value))) {
      return dateFromParts(
        Math.floor(value / 10000),
        Math.floor(value / 100) % 100,
        value % 100
      )
    }
    // epoch秒／ミリ秒。それ以外の小さい数値は1970年になるため受け付けない
    if (value >= 1e12) return validDate(new Date(value))
    if (value >= 1e9) return validDate(new Date(value * 1000))
    return undefined
  }

  if (typeof value !== 'string') return undefined

  const str = value.trim()
  if (str === '') return undefined

  // 20260722 形式（YYYYMMDD）
  let match = str.match(/^(\d{4})(\d{2})(\d{2})$/)
  if (match) return dateFromParts(+match[1], +match[2], +match[3])

  // 2026-07-22 / 2026/7/22 / 2026.7.22（時刻付きも可、時刻は無視して日付のみ）
  match = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/)
  if (match) return dateFromParts(+match[1], +match[2], +match[3])

  // 2026年7月22日
  match = str.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日/)
  if (match) return dateFromParts(+match[1], +match[2], +match[3])

  // ISO文字列など、その他Dateが解釈できる形式
  return validDate(new Date(str))
}

/**
 * ファイル名（R2のキー）から日付を取り出す。
 * 例: 02Posts/dialy-and-poem-for-2026-07-22.md → 2026-07-22
 * publishedAtが欠落・不正な記事の補完用。
 */
export function extractDateFromFilename(key: string): Date | undefined {
  const filename = key.split('/').pop() ?? key

  let match = filename.match(/(20\d{2})[-_/](\d{1,2})[-_/](\d{1,2})/)
  if (match) return dateFromParts(+match[1], +match[2], +match[3])

  match = filename.match(/(20\d{2})(\d{2})(\d{2})/)
  if (match) return dateFromParts(+match[1], +match[2], +match[3])

  return undefined
}

/**
 * YearMonthが受け付ける範囲（2023年〜今年）の日付かどうか。
 * 範囲外（1970年や未来の年）のままArticleを作ると例外でビルド全体が落ちる。
 */
export function isSupportedArticleDate(date: Date): boolean {
  const year = date.getFullYear()
  return YearMonth.startYear <= year && year <= YearMonth.thisYear
}

function validDate(date: Date): Date | undefined {
  return Number.isNaN(date.getTime()) ? undefined : date
}

/** 年月日からUTC深夜のDateを作る。存在しない日付（2026-02-30等）はundefined */
function dateFromParts(year: number, month: number, day: number): Date | undefined {
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return undefined
  }
  return date
}
