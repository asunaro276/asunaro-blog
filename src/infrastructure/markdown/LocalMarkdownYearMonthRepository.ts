import { getCollection } from 'astro:content'
import type { IYearMonthRepository } from '/domain/interfaces/article/IYearMonthRepository'
import { YearMonth } from '/domain/models/article/yearmonth/YearMonth'
import { parseArticleDate, isSupportedArticleDate } from '../date/parseArticleDate'

export class LocalMarkdownYearMonthRepository implements IYearMonthRepository {
  async fetchYearMonths(): Promise<YearMonth[]> {
    const entries = await getCollection('posts', (entry) => {
      // SHOW_DRAFTSが設定されている場合は全記事を取得
      const showDrafts = import.meta.env.SHOW_DRAFTS === 'true' || process.env.SHOW_DRAFTS === 'true'
      if (showDrafts) {
        return true
      }
      // 本番環境では公開記事のみ、開発環境では全記事を取得
      if (import.meta.env.PROD) {
        return entry.data.status === 'published'
      }
      return true
    })

    // 各年月の記事数を集計
    const yearMonthMap = new Map<string, { year: number; month: number; count: number }>()

    for (const entry of entries) {
      // 日付が欠落・不正・範囲外の記事は集計から除外（YearMonth生成で落ちるため）
      const date =
        parseArticleDate(entry.data.publishedAt) ?? parseArticleDate(entry.data.updatedAt)
      if (!date || !isSupportedArticleDate(date)) {
        console.warn(
          `Invalid or missing publishedAt in article ${entry.id}: ${JSON.stringify(entry.data.publishedAt)} (skipped in year-month aggregation)`
        )
        continue
      }
      const year = date.getFullYear()
      const month = date.getMonth() + 1 // getMonth() は 0始まりなので +1
      const key = `${year}-${month}`

      if (yearMonthMap.has(key)) {
        yearMonthMap.get(key)!.count++
      } else {
        yearMonthMap.set(key, { year, month, count: 1 })
      }
    }

    // YearMonth オブジェクトに変換して降順ソート
    const yearMonths = Array.from(yearMonthMap.entries())
      .map(([key, { year, month, count }]) => {
        const yearMonth = new YearMonth(year, month, key, count)
        return yearMonth
      })
      .sort((a, b) => {
        // 年でソート、次に月でソート（降順）
        if (a.year !== b.year) {
          return b.year - a.year
        }
        return b.month - a.month
      })

    return yearMonths
  }
}
