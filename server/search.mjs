// In-memory search over BGG's base games.
// The index is BGG's data dump, so it is never committed or sent to browsers:
// built by scripts/build-bgg-index.mjs, it lives in a private S3 bucket
// (BGG_DATA_BUCKET_NAME/REGION, from the Amplify S3 integration) and is read
// once per server instance. Locally, the file in BGG_INDEX_FILE is used instead.
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';

const INDEX_KEY = 'bgg-games.tsv.gz';

let games; // [{ id, name, year, key }], most-rated first
let ids;   // Set of indexed game ids

/** Lowercase, strip accents and punctuation spacing so "pokemon" finds "Pokémon". */
export function normalize(text) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

let loading;

async function readIndex() {
  const bucket = process.env.BGG_DATA_BUCKET_NAME;
  if (bucket) {
    const s3 = new S3Client({ region: process.env.BGG_DATA_BUCKET_REGION });
    const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: INDEX_KEY }));
    return Buffer.from(await object.Body.transformToByteArray());
  }
  // Local development only (`npm run api` sets it). Never a path in this file, so the
  // adapter's tracing can't package a copy of the index with the server.
  const localFile = process.env.BGG_INDEX_FILE;
  try {
    if (!localFile) throw new Error('unset');
    return await readFile(localFile);
  } catch {
    throw new Error('No game index: set BGG_DATA_BUCKET_NAME, or run scripts/build-bgg-index.mjs for local use.');
  }
}

function load() {
  loading ??= readIndex()
    .then(gz => {
      games = gunzipSync(gz).toString('utf8').split('\n').map(line => {
        const [id, name, year] = line.split('\t');
        return { id: Number(id), name, year: Number(year) || null, key: normalize(name) };
      });
      ids = new Set(games.map(game => game.id));
      return games;
    })
    .catch(err => {
      loading = undefined; // retry on the next request
      throw err;
    });
  return loading;
}

/** Up to `limit` games: names starting with the query first, then names containing it. */
export async function searchGames(query, limit = 10) {
  const q = normalize(query);
  if (!q) return [];
  const all = await load();
  const starts = [];
  const contains = [];
  for (const game of all) {
    if (game.key.startsWith(q)) {
      starts.push(game);
      if (starts.length === limit) break;
    } else if (contains.length < limit && game.key.includes(q)) {
      contains.push(game);
    }
  }
  return [...starts, ...contains].slice(0, limit).map(({ id, name, year }) => ({ id, name, year }));
}

/** Whether an id is a base game in the index (so /add can't be used for arbitrary ids). */
export async function isIndexedGame(id) {
  await load();
  return ids.has(id);
}
