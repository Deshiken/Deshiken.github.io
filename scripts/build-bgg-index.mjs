// Builds the Add Game search index from BGG's data dump (boardgames_ranks.csv,
// downloadable from boardgamegeek.com/data_dumps):
//
//   node scripts/build-bgg-index.mjs ~/Downloads/boardgames_ranks.csv
//
// Writes .bgg-index/bgg-games.tsv.gz (gitignored): base games only (no expansions),
// most-rated first, one "id<TAB>name<TAB>year" line each. The file is BGG's data,
// so it is never committed: upload it to the private data bucket, where the API
// server reads it (BGG_DATA_BUCKET_NAME):
//
//   aws s3 cp .bgg-index/bgg-games.tsv.gz s3://<bucket>/bgg-games.tsv.gz
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const input = process.argv[2];
if (!input) {
  console.error('Usage: node scripts/build-bgg-index.mjs <path to boardgames_ranks.csv>');
  process.exit(1);
}

/** Minimal RFC 4180 CSV parser (quoted fields, "" escapes, commas/newlines in quotes). */
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const [header, ...rows] = parseCsv(readFileSync(input, 'utf8').replace(/^\uFEFF/, ''));
const col = name => {
  const i = header.indexOf(name);
  if (i < 0) throw new Error(`Column "${name}" not found in ${input}`);
  return i;
};
const [ID, NAME, YEAR, RATED, EXP] = ['id', 'name', 'yearpublished', 'usersrated', 'is_expansion'].map(col);

const games = rows
  .filter(r => r.length > EXP && r[EXP] !== '1')
  .map(r => ({
    id: Number(r[ID]),
    // Tabs/newlines would break the index format; names never need them.
    name: r[NAME].replace(/[\t\r\n]+/g, ' ').trim(),
    year: Number.parseInt(r[YEAR], 10) || 0,
    rated: Number.parseInt(r[RATED], 10) || 0,
  }))
  .filter(g => g.id > 0 && g.name)
  .sort((a, b) => b.rated - a.rated || a.name.localeCompare(b.name));

// One game per line: id \t name \t year
const index = games.map(g => `${g.id}\t${g.name}\t${g.year || ''}`).join('\n');
const outDir = new URL('../.bgg-index/', import.meta.url);
mkdirSync(outDir, { recursive: true });
const out = new URL('bgg-games.tsv.gz', outDir);
writeFileSync(out, gzipSync(index, { level: 9 }));
console.log(`Wrote ${games.length} games to ${out.pathname}`);
