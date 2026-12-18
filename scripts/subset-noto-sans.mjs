// ビルド後の各HTMLについて、ページ内テキストに現れる文字だけを含む
// Google Fonts text= サブセットURLへ Noto Sans JP の link を置換する。
// 実験用: クライアント側で後から描画される文字は含まれないため、
// かな・英数字・記号の基本集合を常に含める。
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const DIST = new URL('../dist', import.meta.url).pathname;
const BASE =
  'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789' +
  'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん' +
  'ぁぃぅぇぉっゃゅょゎがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ' +
  'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン' +
  'ァィゥェォッャュョヮガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポー' +
  '、。・：；？！「」『』（）［］｛｝〈〉《》【】…‥〜～％＠＃＄＆＊＋－＝／＼｜＾＿｀' +
  '.,:;?!()[]{}<>@#$%&*+-=/\\|^_`~\'"';
const CHUNK = 180;

async function* htmlFiles(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* htmlFiles(p);
    else if (e.name.endsWith('.html')) yield p;
  }
}

function visibleText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (m, body) => {
      if (body[0] === '#') {
        const cp = body[1] === 'x' || body[1] === 'X'
          ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : ' ';
      }
      return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[body] ?? ' ';
    });
}

let count = 0;
for await (const file of htmlFiles(DIST)) {
  const html = await readFile(file, 'utf8');
  const tag = html.match(/<link[^>]*data-noto-sans-subset[^>]*>/);
  if (!tag) continue;
  const chars = new Set([...BASE]);
  for (const ch of visibleText(html)) {
    if (ch.codePointAt(0) > 0x20 && ch !== '\u007f') chars.add(ch);
  }
  const list = [...chars];
  const links = [];
  for (let i = 0; i < list.length; i += CHUNK) {
    const text = encodeURIComponent(list.slice(i, i + CHUNK).join(''));
    links.push(
      `<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&text=${text}&display=swap" rel="stylesheet">`,
    );
  }
  await writeFile(file, html.replace(tag[0], links.join('\n\t\t')));
  count++;
}
console.log(`subset-noto-sans: rewrote ${count} html files`);
