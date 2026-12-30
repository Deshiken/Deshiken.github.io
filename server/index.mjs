// API server, deployed by @aws-amplifygen3/adapter-nodejs under /api
// (see "servers" in amplify.jsonc). Locally, `npm run dev` starts it and the
// Angular dev server proxies /api to it (proxy.conf.json).
//
// Environment:
//   AMPLIFY_BACKEND_URL, AMPLIFY_BACKEND_PUBLISHABLE_KEY  provided by Amplify / `local run`
//   BGG_TOKEN  secret: `aws amplifygen3 var set BGG_TOKEN --secret`, or .secrets/bgg.env locally
//   BGG_DATA_BUCKET_NAME/REGION  private bucket holding the game search index (S3 integration)
import { createServer } from 'node:http';
import { createClient } from '@aws-amplifygen3/backend-client-js';
import { verifyUser } from './auth.mjs';
import { BggError, fetchGameDetails, fetchOwnedGames, lookupGame } from './bgg.mjs';
import { clientIp, createRateLimiter } from './rate-limit.mjs';
import { isIndexedGame, searchGames } from './search.mjs';

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 3100);
const IMPORT_COOLDOWN_MS = 30_000;
const lastImportByUser = new Map();
const ADD_COOLDOWN_MS = 2_000;
const lastAddByUser = new Map();
// Search runs as people type, so allow a burst, then one search a second.
const searchWait = createRateLimiter({ burst: 60, perSecond: 1 });
// One lookup per game added. Kept below lookupGame's limit for all visitors (60 a
// minute), so one visitor can't use it up: at most 40 in any minute.
const lookupWait = createRateLimiter({ burst: 20, perSecond: 1 / 3 });

function config() {
  return {
    backendUrl: process.env.AMPLIFY_BACKEND_URL,
    publishableKey: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY,
    bggToken: process.env.BGG_TOKEN,
  };
}

function send(response, status, body, headers = {}) {
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
  response.end(JSON.stringify(body));
}

async function readJson(request, limit = 2048) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new BggError('Request too large.', 413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw new BggError('Invalid JSON.', 400);
  }
}

async function handleImport(request, response) {
  const { backendUrl, publishableKey, bggToken } = config();
  if (!backendUrl || !publishableKey || !bggToken) {
    console.error('Import unavailable: missing', Object.entries(config()).filter(([, v]) => !v).map(([k]) => k));
    return send(response, 503, { error: 'Importing from BoardGameGeek is not available right now.' });
  }

  const user = await verifyUser(request.headers.authorization, backendUrl);
  if (!user) return send(response, 401, { error: 'Please sign in to import games.' });

  const { username } = await readJson(request);
  const bggUsername = typeof username === 'string' ? username.trim() : '';
  if (!/^[\w .-]{1,50}$/.test(bggUsername)) {
    return send(response, 400, { error: 'Enter a valid BoardGameGeek username.' });
  }

  const last = lastImportByUser.get(user.userId) ?? 0;
  if (Date.now() - last < IMPORT_COOLDOWN_MS) {
    return send(response, 429, { error: 'Please wait a little before importing again.' });
  }
  lastImportByUser.set(user.userId, Date.now());

  let games;
  try {
    games = await fetchOwnedGames(bggUsername, bggToken);
  } catch (err) {
    lastImportByUser.delete(user.userId); // a failed lookup shouldn't block a retry
    throw err;
  }
  if (games.length === 0) {
    return send(response, 200, { imported: 0, message: `${bggUsername} has no owned base games on BoardGameGeek.` });
  }

  // Save as the user (their JWT), so row-level security limits writes to their own rows.
  const backend = createClient(backendUrl, publishableKey, { webTokenProvider: () => user.token });
  const now = new Date().toISOString();
  const rows = games.map(game => ({ ...game, owner_id: user.userId, bgg_username: bggUsername, updated_at: now }));
  const { error } = await backend.from('user_games').upsert(rows, { onConflict: 'owner_id,bgg_id' });
  if (error) {
    console.error('Saving imported games failed:', error.message);
    return send(response, 500, { error: 'The games could not be saved. Please try again.' });
  }
  return send(response, 200, { imported: rows.length });
}

// Public: the tier list works without an account.
async function handleSearch(request, response, url) {
  const wait = searchWait(clientIp(request));
  if (wait > 0) {
    return send(response, 429, { error: 'Too many searches. Please wait a few seconds and try again.' }, { 'retry-after': String(wait) });
  }
  const q = (url.searchParams.get('q') ?? '').slice(0, 100);
  try {
    return send(response, 200, { results: await searchGames(q, 10) });
  } catch (err) {
    console.error('Game index unavailable:', err.message);
    return send(response, 503, { error: 'Game search is not available right now. Please try again later.' });
  }
}

// Public, like search: name and image of one indexed game, for a tier list card.
async function handleGame(request, response, url) {
  const wait = lookupWait(clientIp(request));
  if (wait > 0) {
    return send(response, 429, { error: 'Too many games added at once. Please wait a few seconds and try again.' }, { 'retry-after': String(wait) });
  }
  const { bggToken } = config();
  if (!bggToken) return send(response, 503, { error: 'Adding games is not available right now.' });

  const bggId = Number(url.searchParams.get('id'));
  let indexed;
  try {
    indexed = Number.isInteger(bggId) && (await isIndexedGame(bggId));
  } catch (err) {
    console.error('Game index unavailable:', err.message);
    return send(response, 503, { error: 'Adding games is not available right now. Please try again later.' });
  }
  if (!indexed) return send(response, 400, { error: 'Choose a game from the list.' });

  const game = await lookupGame(bggId, bggToken);
  if (!game) return send(response, 404, { error: 'BoardGameGeek has no details for that game.' });
  return send(response, 200, { game });
}

async function handleAdd(request, response) {
  const { backendUrl, publishableKey, bggToken } = config();
  if (!backendUrl || !publishableKey || !bggToken) {
    return send(response, 503, { error: 'Adding games is not available right now.' });
  }
  const user = await verifyUser(request.headers.authorization, backendUrl);
  if (!user) return send(response, 401, { error: 'Please sign in to add games.' });

  const { id } = await readJson(request);
  const bggId = Number(id);
  let indexed;
  try {
    indexed = Number.isInteger(bggId) && (await isIndexedGame(bggId));
  } catch (err) {
    console.error('Game index unavailable:', err.message);
    return send(response, 503, { error: 'Adding games is not available right now. Please try again later.' });
  }
  if (!indexed) {
    return send(response, 400, { error: 'Choose a game from the list.' });
  }

  const last = lastAddByUser.get(user.userId) ?? 0;
  if (Date.now() - last < ADD_COOLDOWN_MS) {
    return send(response, 429, { error: 'Please wait a moment before adding another game.' });
  }
  lastAddByUser.set(user.userId, Date.now());

  // As the user, so row-level security applies to both the check and the write.
  const backend = createClient(backendUrl, publishableKey, { webTokenProvider: () => user.token });
  const existing = await backend.from('user_games').select('name').eq('bgg_id', bggId).maybeSingle();
  if (existing.error) {
    console.error('Checking for an existing game failed:', existing.error.message);
    return send(response, 500, { error: 'The game could not be added. Please try again.' });
  }
  if (existing.data) {
    return send(response, 200, { added: false, alreadyAdded: true, name: existing.data.name });
  }

  const [game] = await fetchGameDetails([bggId], bggToken);
  if (!game) return send(response, 404, { error: 'BoardGameGeek has no details for that game.' });

  const { error } = await backend.from('user_games').insert({
    ...game, owner_id: user.userId, bgg_username: null, updated_at: new Date().toISOString(),
  });
  if (error?.code === '23505') {
    // Added by a parallel request (e.g. a double click) since the check above.
    return send(response, 200, { added: false, alreadyAdded: true, name: game.name });
  }
  if (error) {
    console.error('Saving an added game failed:', error.message);
    return send(response, 500, { error: 'The game could not be added. Please try again.' });
  }
  return send(response, 200, { added: true, name: game.name });
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const path = url.pathname;
  try {
    if (path === '/api/health' && request.method === 'GET') {
      const c = config();
      return send(response, 200, { ok: true, backend: !!c.backendUrl && !!c.publishableKey, bgg: !!c.bggToken });
    }
    if (path === '/api/bgg/import') {
      if (request.method !== 'POST') return send(response, 405, { error: 'Method not allowed.' });
      return await handleImport(request, response);
    }
    if (path === '/api/bgg/search') {
      if (request.method !== 'GET') return send(response, 405, { error: 'Method not allowed.' });
      return await handleSearch(request, response, url);
    }
    if (path === '/api/bgg/game') {
      if (request.method !== 'GET') return send(response, 405, { error: 'Method not allowed.' });
      return await handleGame(request, response, url);
    }
    if (path === '/api/bgg/add') {
      if (request.method !== 'POST') return send(response, 405, { error: 'Method not allowed.' });
      return await handleAdd(request, response);
    }
    return send(response, 404, { error: 'Not found.' });
  } catch (err) {
    if (err instanceof BggError) return send(response, err.status, { error: err.message });
    console.error('Unexpected error:', err);
    return send(response, 500, { error: 'Something went wrong. Please try again.' });
  }
});

server.listen(port, host, () => console.log(`API server listening on http://${host}:${port}`));
