import { getCollection, getEntry } from 'astro:content'
import { marked } from 'marked'
import type { IArticleRepository, ArticleInfo } from '/domain/interfaces/article/IArticleRepository'
import { Article } from '/domain/models/article/Article'
import { Category } from '/domain/models/article/category/Category'
import { Tag } from '/domain/models/article/tag/Tag'
import { CoverImage } from '/domain/models/article/cover-image/CoverImage'
import { Page } from '/domain/models/page/Page'
import type { YearMonth } from '/domain/models/article/yearmonth/YearMonth'
import { parseArticleDate, isSupportedArticleDate } from '../date/parseArticleDate'
import { resolveArticleTitle } from './resolveArticleTitle'

/**
 * Markdown内の相対パス画像を絶対パスに変換
 * - ../assets/image.png → /assets/image.png
 */
function transformMarkdownImagePaths(markdown: string): string {
  return markdown.replace(/!\[([^\]]*)\]\(\.\.\/assets\/([^)]+)\)/g, '![$1](/assets/$2)')
}

/**
 * coverImageの相対パスを絶対パスに変換
 * - ../assets/cover.png → /assets/cover.png
 */
function transformCoverImagePath(coverImagePath: string): string {
  return coverImagePath.replace(/^\.\.\/assets\//, '/assets/')
}

/**
 * tagsの正規化
 * R2ローダーはparseDataを通さないため、frontmatterにtagsがない記事は
 * undefinedのまま届く。文字列で書かれている場合も含めて配列に揃える。
 */
function normalizeTags(tags: unknown): Tag[] {
  if (Array.isArray(tags)) {
    return tags.map((t) => new Tag(String(t), String(t)))
  }
  if (typeof tags === 'string' && tags.trim() !== '') {
    return tags.split(',').map((t) => t.trim()).filter(Boolean).map((t) => new Tag(t, t))
  }
  return []
}

/**
 * 公開日の解決
 * publishedAtが欠落・不正・範囲外（2023年〜今年の外）の場合は
 * updatedAtで補完し、それも駄目ならundefinedを返す。
 * 以前はnew Date(0)（1970年）にフォールバックしており、
 * YearMonthの範囲チェックでビルド全体が落ちていた。
 */
function resolvePublishedAt(entry: any): Date | undefined {
  const published =
    parseArticleDate(entry.data.publishedAt) ?? parseArticleDate(entry.data.updatedAt)
  return published && isSupportedArticleDate(published) ? published : undefined
}

export class LocalMarkdownArticleRepository implements IArticleRepository {
  async fetchArticleById(articleId: string): Promise<Article> {
    const entry = await getEntry('posts', articleId)

    if (!entry) {
      throw new Error(`Article not found: ${articleId}`)
    }

    const title = resolveArticleTitle(entry.data.title, entry.body)

    // Markdown内の画像パスを変換してからHTMLに変換
    const transformedMarkdown = transformMarkdownImagePaths(entry.body ?? "本文はまだ書かれていません")
    const htmlBody = await marked.parse(transformedMarkdown)

    // coverImageの処理（Astroのimage()型またはURL文字列）
    let coverImage: CoverImage
    if (!entry.data.coverImage) {
      // coverImageがない場合のデフォルト
      coverImage = new CoverImage(
        title,
        entry.data.coverImageAlt || title,
        entry.data.description ?? '',
        'default-cover.svg',
        630,
        1200,
        '/images/default-cover.svg',
        undefined
      )
    } else if (typeof entry.data.coverImage === 'string') {
      // R2からのURL文字列、または相対パス
      const coverImageUrl = transformCoverImagePath(entry.data.coverImage)
      coverImage = new CoverImage(
        title,
        entry.data.coverImageAlt || title,
        entry.data.description ?? '',
        coverImageUrl.split('/').pop() || 'cover.jpg',
        630,
        1200,
        coverImageUrl,
        undefined
      )
    } else {
      // Astroの画像オブジェクト（globローダー使用時）
      coverImage = new CoverImage(
        title,
        entry.data.coverImageAlt || title,
        entry.data.description ?? '',
        'cover.jpg',
        entry.data.coverImage.height || 630,
        entry.data.coverImage.width || 1200,
        entry.data.coverImage.src || '',
        entry.data.coverImage // Astroの画像オブジェクト全体を渡す
      )
    }

    // 日付が不正でもビルドを落とさないよう、警告付きで今日の日付に補完する
    let publishedAt = resolvePublishedAt(entry)
    if (!publishedAt) {
      console.warn(
        `Invalid or missing publishedAt in article ${entry.id}: ${JSON.stringify(entry.data.publishedAt)} (treated as today)`
      )
      publishedAt = new Date()
    }
    const updatedAt = parseArticleDate(entry.data.updatedAt) ?? publishedAt

    return Article.create(
      entry.id,
      title,
      entry.data.description ?? '',
      coverImage,
      new Category(entry.data.category ?? 'other', entry.data.category ?? 'other'),
      normalizeTags(entry.data.tags),
      htmlBody,
      updatedAt.toISOString(),
      publishedAt.toISOString()
    )
  }

  async fetchArticlesByCategory(category: Category, page: Page): Promise<ArticleInfo> {
    const allArticles = await this.fetchAllArticles()
    const filtered = allArticles.articles.filter(
      a => a.category.id === category.id
    )

    return this._paginate(filtered, page)
  }

  async fetchArticlesByTag(tag: Tag, page: Page): Promise<ArticleInfo> {
    const allArticles = await this.fetchAllArticles()
    const filtered = allArticles.articles.filter(
      a => a.tags.some(t => t.id === tag.id)
    )

    return this._paginate(filtered, page)
  }

  async fetchArticlesByYearMonth(yearmonth: YearMonth, page: Page): Promise<ArticleInfo> {
    const allArticles = await this.fetchAllArticles()
    const filtered = allArticles.articles.filter(
      a => a.yearmonth.value === yearmonth.value
    )

    return this._paginate(filtered, page)
  }

  async fetchArticles(page: Page): Promise<ArticleInfo> {
    const allArticles = await this.fetchAllArticles()
    return this._paginate(allArticles.articles, page)
  }

  async fetchAllArticles(): Promise<ArticleInfo> {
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

    const mapped = await Promise.all(
      entries.map(async (entry: any) => {
        // 日付が欠落・不正・範囲外の記事は、ビルド全体を落とさず警告付きでスキップ
        const publishedAt = resolvePublishedAt(entry)
        if (!publishedAt) {
          console.warn(
            `Invalid or missing publishedAt in article ${entry.id}: ${JSON.stringify(entry.data.publishedAt)} (skipped)`
          )
          return null
        }
        const updatedAt = parseArticleDate(entry.data.updatedAt) ?? publishedAt
        const title = resolveArticleTitle(entry.data.title, entry.body)

        // Markdown内の画像パスを変換してからHTMLに変換
        const transformedMarkdown = transformMarkdownImagePaths(entry.body ?? "")
        const htmlBody = await marked.parse(transformedMarkdown)

        // coverImageの処理（Astroのimage()型またはURL文字列）
        let coverImage: CoverImage
        if (!entry.data.coverImage) {
          // coverImageがない場合のデフォルト
          coverImage = new CoverImage(
            title,
            entry.data.coverImageAlt || title,
            entry.data.description ?? '',
            'default-cover.svg',
            630,
            1200,
            '/images/default-cover.svg',
            undefined
          )
        } else if (typeof entry.data.coverImage === 'string') {
          // R2からのURL文字列、または相対パス
          const coverImageUrl = transformCoverImagePath(entry.data.coverImage)
          coverImage = new CoverImage(
            title,
            entry.data.coverImageAlt || title,
            entry.data.description ?? '',
            coverImageUrl.split('/').pop() || 'cover.jpg',
            630,
            1200,
            coverImageUrl,
            undefined
          )
        } else {
          // Astroの画像オブジェクト（globローダー使用時）
          coverImage = new CoverImage(
            title,
            entry.data.coverImageAlt || title,
            entry.data.description ?? '',
            'cover.jpg',
            entry.data.coverImage.height || 630,
            entry.data.coverImage.width || 1200,
            entry.data.coverImage.src || '',
            entry.data.coverImage // Astroの画像オブジェクト全体を渡す
          )
        }

        return Article.create(
          entry.id,
          title,
          entry.data.description ?? '',
          coverImage,
          new Category(entry.data.category ?? 'other', entry.data.category ?? 'other'),
          normalizeTags(entry.data.tags),
          htmlBody,
          updatedAt.toISOString(),
          publishedAt.toISOString()
        )
      })
    )
    const articles = mapped.filter((a): a is Article => a !== null)

    // publishedAtで降順ソート
    articles.sort((a, b) =>
      new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
    )

    return {
      articles,
      totalCount: articles.length
    }
  }

  private _paginate(articles: Article[], page: Page): ArticleInfo {
    const skip = page.hasPrev() ? page.prev.value * Page.ARTICLE_NUM_PER_PAGE : 0
    const paginatedArticles = articles.slice(skip, skip + Page.ARTICLE_NUM_PER_PAGE)

    return {
      articles: paginatedArticles,
      totalCount: articles.length
    }
  }
}
