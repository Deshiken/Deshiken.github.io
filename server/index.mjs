// API server, deployed by @aws-amplifygen3/adapter-nodejs under /api
// (see "servers" in amplify.jsonc). Locally, `npm run dev` starts it and the
// Angular dev server proxies /api to it (proxy.conf.json).
//
// Environment:
//   AMPLIFY_BACKEND_URL, AMPLIFY_BACKEND_PUBLISHABLE_KEY  provided by Amplify / `local run`
//   BGG_TOKEN  secret: `aws amplifygen3 var set BGG_TOKEN --secret`, or .secrets/bgg.env locally
import { createServer } from 'node:http';
import { createClient } from '@aws-amplifygen3/backend-client-js';
import { verifyUser } from './auth.mjs';
import { BggError, fetchOwnedGames } from './bgg.mjs';

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 3100);
const IMPORT_COOLDOWN_MS = 30_000;
const lastImportByUser = new Map();

function config() {
  return {
    backendUrl: process.env.AMPLIFY_BACKEND_URL,
    publishableKey: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY,
    bggToken: process.env.BGG_TOKEN,
  };
}

function send(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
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

const server = createServer(async (request, response) => {
  const path = new URL(request.url ?? '/', 'http://localhost').pathname;
  try {
    if (path === '/api/health' && request.method === 'GET') {
      const c = config();
      return send(response, 200, { ok: true, backend: !!c.backendUrl && !!c.publishableKey, bgg: !!c.bggToken });
    }
    if (path === '/api/bgg/import') {
      if (request.method !== 'POST') return send(response, 405, { error: 'Method not allowed.' });
      return await handleImport(request, response);
    }
    return send(response, 404, { error: 'Not found.' });
  } catch (err) {
    if (err instanceof BggError) return send(response, err.status, { error: err.message });
    console.error('Unexpected error:', err);
    return send(response, 500, { error: 'Something went wrong. Please try again.' });
  }
});

server.listen(port, host, () => console.log(`API server listening on http://${host}:${port}`));
