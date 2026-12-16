import type { Loader } from 'astro/loaders';
import matter from 'gray-matter';
import { createHash } from 'crypto';
import { R2Client } from './Client';
import {
  parseArticleDate,
  extractDateFromFilename,
  isSupportedArticleDate,
} from '../date/parseArticleDate';
import { resolveArticleTitle } from '../markdown/resolveArticleTitle';

export interface R2LoaderOptions {
  bucket: string;
  endpoint?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  publicUrl?: string;
}

/**
 * ObsidianのローカルMarkdown画像記法をR2公開URLに変換
 * - ![[image.png]] → ![](https://asunaroblog.net/image.png)
 * - ![](./path/to/image.png) → ![](https://asunaroblog.net/path/to/image.png)
 * - ![](image.png) → ![](https://asunaroblog.net/image.png)
 */
export function transformImageUrls(markdown: string, publicUrl: string): string {
  if (!publicUrl) {
    return markdown;
  }

  // R2公開URLの末尾スラッシュを除去
  const baseUrl = publicUrl.replace(/\/$/, '');

  // パターン1: Obsidian Wikiリンク形式 ![[image.png]] → ![](https://assets.asunaroblog.net/image.png)
  let transformed = markdown.replace(
    /!\[\[([^\]]+\.(png|jpg|jpeg|gif|webp|svg))\]\]/gi,
    (match, filename) => {
      // ファイル名から相対パス記号を除去
      const cleanFilename = filename.replace(/^\.\//, '');
      return `![](${baseUrl}/${cleanFilename})`;
    }
  );

  // パターン2: Markdown形式の相対パス ![alt](./path/to/image.png) → ![alt](https://assets.asunaroblog.net/path/to/image.png)
  transformed = transformed.replace(
    /!\[([^\]]*)\]\(\.\/([^)]+\.(png|jpg|jpeg|gif|webp|svg))\)/gi,
    (match, alt, path) => {
      return `![${alt}](${baseUrl}/${path})`;
    }
  );

  // パターン3: Markdown形式の相対パス（./ なし） ![alt](image.png) → ![alt](https://asunaroblog.net/image.png)
  // ただし、既にhttps://で始まっている場合はスキップ
  transformed = transformed.replace(
    /!\[([^\]]*)\]\((?!https?:\/\/)([^)]+\.(png|jpg|jpeg|gif|webp|svg))\)/gi,
    (match, alt, path) => {
      return `![${alt}](${baseUrl}/${path})`;
    }
  );

  return transformed;
}

/**
 * coverImageのパスをR2公開URLに変換
 * - cover.webp → https://assets.asunaroblog.net/assets/cover.webp
 * - ../assets/cover.png → https://assets.asunaroblog.net/assets/cover.png
 */
export function transformCoverImageUrl(coverImage: string, publicUrl: string): string {
  if (!publicUrl) {
    return coverImage;
  }

  const baseUrl = publicUrl.replace(/\/$/, '');

  // 相対パス記号を除去してファイル名を抽出
  // ../assets/cover.png → assets/cover.png
  // ./assets/cover.png → assets/cover.png
  // cover.png → cover.png
  const cleanPath = coverImage.replace(/^\.\.\//, '').replace(/^\.\//, '');

  // assets/ で始まる場合はそのまま、そうでない場合は assets/ を追加
  const finalPath = cleanPath.startsWith('assets/')
    ? cleanPath
    : `assets/${cleanPath}`;

  return `${baseUrl}/${finalPath}`;
}

/**
 * Cloudflare R2用のAstro Custom Loader
 * R2バケットからMarkdownファイルを取得してContent Collectionに追加
 */
export function r2Loader(options: R2LoaderOptions): Loader {
  return {
    name: 'r2-loader',
    load: async ({ store, logger, generateDigest }) => {
      // Storybookなど記事データが不要なビルドではR2への接続自体をスキップする
      if (process.env.SKIP_R2_CONTENT === '1') {
        logger.info('SKIP_R2_CONTENT=1: skipping R2 content loading');
        store.clear();
        return;
      }

      logger.info(`Loading posts from R2 bucket: ${options.bucket}`);

      // 環境変数から認証情報を取得（オプションで上書き可能）
      const endpoint = options.endpoint ?? import.meta.env.R2_ENDPOINT ?? process.env.R2_ENDPOINT;
      const accessKeyId = options.accessKeyId ?? import.meta.env.R2_ACCESS_KEY_ID ?? process.env.R2_ACCESS_KEY_ID;
      const secretAccessKey = options.secretAccessKey ?? import.meta.env.R2_SECRET_ACCESS_KEY ?? process.env.R2_SECRET_ACCESS_KEY;
      const publicUrl = options.publicUrl ?? import.meta.env.R2_PUBLIC_URL ?? process.env.R2_PUBLIC_URL;

      if (!endpoint || !accessKeyId || !secretAccessKey) {
        throw new Error(
          'R2 credentials not found. Please set R2_ENDPOINT, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY in environment variables.'
        );
      }

      if (publicUrl) {
        logger.info(`R2 public URL configured: ${publicUrl}`);
      } else {
        logger.warn('R2_PUBLIC_URL not set. Image URLs will not be transformed.');
      }

      // R2クライアント初期化
      const client = new R2Client(endpoint, accessKeyId, secretAccessKey);

      try {
        // ストアをクリア（全記事を再取得）
        store.clear();

        // Markdownファイル一覧を取得
        const fileKeys = await client.listMarkdownFiles(options.bucket);
        logger.info(`Found ${fileKeys.length} markdown files in R2`);

        // 各ファイルを処理
        for (const key of fileKeys) {
          try {
            // ファイル内容を取得
            const content = await client.getMarkdownContent(options.bucket, key);

            // frontmatterをパース
            const { data, content: body } = matter(content);

            // ObsidianのローカルMarkdown画像記法をR2公開URLに変換
            const transformedBody = publicUrl ? transformImageUrls(body, publicUrl) : body;

            // coverImageをR2公開URLに変換
            if (data.coverImage && typeof data.coverImage === 'string' && publicUrl) {
              data.coverImage = transformCoverImageUrl(data.coverImage, publicUrl);
            }

            // frontmatterの正規化
            // このローダーはparseData（スキーマ検証）を通さないため、
            // tagsがない／文字列の記事がそのまま届き、利用側の.mapで落ちる。
            // スキーマ（tags: string[]、デフォルト[]）に合わせてここで揃える。
            if (Array.isArray(data.tags)) {
              data.tags = data.tags.map((t: unknown) => String(t));
            } else if (typeof data.tags === 'string' && data.tags.trim() !== '') {
              data.tags = data.tags.split(',').map((t: string) => t.trim()).filter(Boolean);
            } else {
              if (data.tags !== undefined && data.tags !== null) {
                logger.warn(`Invalid tags in ${key}: ${JSON.stringify(data.tags)} (treated as [])`);
              } else {
                logger.warn(`Missing tags in ${key} (treated as [])`);
              }
              data.tags = [];
            }
            if (data.description === undefined || data.description === null) {
              logger.warn(`Missing description in ${key} (treated as '')`);
              data.description = '';
            }
            if (!data.category) {
              logger.warn(`Missing category in ${key} (treated as 'other')`);
              data.category = 'other';
            }
            // titleが欠落・空だとFEATUREDや記事ページでタイトルが空表示になるため補完する
            const resolvedTitle = resolveArticleTitle(data.title, body, key);
            if (resolvedTitle !== data.title) {
              logger.warn(`Missing title in ${key} (treated as '${resolvedTitle}')`);
              data.title = resolvedTitle;
            }

            // 日付の正規化
            // publishedAtが欠落・不正形式だと利用側で1970年として解釈され、
            // YearMonthの範囲チェックでビルド全体が落ちる。
            // 別名フィールド→ファイル名の日付の順に補完し、
            // それでも決まらない／範囲外（2023年〜今年）の記事は
            // 警告を出してスキップする。
            const publishedAt =
              parseArticleDate(data.publishedAt) ??
              parseArticleDate(data.date) ??
              parseArticleDate(data.createdAt) ??
              parseArticleDate(data.created) ??
              extractDateFromFilename(key);
            if (!publishedAt || !isSupportedArticleDate(publishedAt)) {
              logger.warn(
                `Invalid or missing publishedAt in ${key}: ${JSON.stringify(data.publishedAt)} (skipped)`
              );
              continue;
            }
            if (!(data.publishedAt instanceof Date) || data.publishedAt.getTime() !== publishedAt.getTime()) {
              logger.warn(
                `Normalized publishedAt in ${key}: ${JSON.stringify(data.publishedAt)} -> ${publishedAt.toISOString()}`
              );
            }
            data.publishedAt = publishedAt;

            const updatedAt = parseArticleDate(data.updatedAt);
            if (data.updatedAt !== undefined && data.updatedAt !== null && !updatedAt) {
              logger.warn(
                `Invalid updatedAt in ${key}: ${JSON.stringify(data.updatedAt)} (treated as publishedAt)`
              );
            }
            data.updatedAt = updatedAt ?? publishedAt;

            // IDを生成
            // 1. frontmatterにslugがあればそれを使用
            // 2. なければファイル名のハッシュ値を生成（短縮版）
            const id = data.slug || createHash('md5').update(key).digest('hex').substring(0, 12);

            // Content Collectionにエントリーを追加
            store.set({
              id,
              data,
              body: transformedBody,
              // digestを生成してキャッシュ管理
              digest: generateDigest(content),
            });

            logger.info(`Loaded: ${id}`);
          } catch (error) {
            logger.error(`Failed to load ${key}: ${error instanceof Error ? error.message : 'Unknown error'}`);
          }
        }

        logger.info(`Successfully loaded ${fileKeys.length} posts from R2`);
      } catch (error) {
        logger.error(`Failed to load from R2: ${error instanceof Error ? error.message : 'Unknown error'}`);
        throw error;
      }
    },
  };
}
