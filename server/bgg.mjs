// BoardGameGeek XML API2 client: owned base games for a user, with details.
// Runs server-side only, because every request carries the secret BGG token.
import { XMLParser } from 'fast-xml-parser';

const BGG_API = 'https://boardgamegeek.com/xmlapi2';
const THING_BATCH_SIZE = 20;          // BGG's limit on ids per /thing request
const THING_BATCH_PAUSE_MS = 1500;    // be polite between /thing requests
const COLLECTION_RETRY_DELAYS_MS = [2000, 3000, 5000, 8000, 12000]; // while BGG answers 202

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  isArray: name => ['item', 'link', 'name', 'error'].includes(name),
});

/** An error whose message is safe to show the user, with the HTTP status to answer with. */
export class BggError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function bggGet(path, params, token) {
  const url = `${BGG_API}/${path}?${new URLSearchParams(params)}`;
  let response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/xml' },
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new BggError('BoardGameGeek could not be reached. Please try again later.');
  }
  if (response.status === 429) {
    throw new BggError('BoardGameGeek is limiting requests right now. Please wait a minute and try again.', 429);
  }
  if (response.status === 401 || response.status === 403) {
    console.error(`BGG refused the API token (${response.status})`);
    throw new BggError('The import service is misconfigured. Please try again later.', 500);
  }
  if (response.status !== 200 && response.status !== 202) {
    throw new BggError(`BoardGameGeek returned an error (${response.status}). Please try again later.`);
  }
  return { status: response.status, body: parser.parse(await response.text()) };
}

function errorMessage(body) {
  const message = body?.errors?.error?.[0]?.message ?? body?.error?.[0]?.message;
  return typeof message === 'string' ? message : null;
}

/** Ids of the base games (no expansions) the BGG user marks as owned. */
async function fetchOwnedGameIds(username, token) {
  const params = { username, own: 1, subtype: 'boardgame', excludesubtype: 'boardgameexpansion' };
  for (let attempt = 0; ; attempt++) {
    const { status, body } = await bggGet('collection', params, token);
    if (status === 202) {
      // BGG queues collection requests and answers 202 until the result is ready.
      if (attempt >= COLLECTION_RETRY_DELAYS_MS.length) {
        throw new BggError('BoardGameGeek is still preparing this collection. Please try again in a minute.', 503);
      }
      await sleep(COLLECTION_RETRY_DELAYS_MS[attempt]);
      continue;
    }
    const message = errorMessage(body);
    if (message) {
      const notFound = /invalid username/i.test(message);
      throw new BggError(notFound ? `No BoardGameGeek user named "${username}" was found.` : message, notFound ? 404 : 502);
    }
    const items = body?.items?.item ?? [];
    return [...new Set(items.map(item => Number(item.objectid)).filter(id => id > 0))];
  }
}

const intValue = node => {
  const n = Number.parseInt(node?.value, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

function toGame(item) {
  const links = item.link ?? [];
  const valuesOf = type => [...new Set(links.filter(l => l.type === type).map(l => String(l.value)))];
  const primary = (item.name ?? []).find(n => n.type === 'primary') ?? item.name?.[0];
  return {
    bgg_id: Number(item.id),
    name: String(primary?.value ?? `BGG game ${item.id}`),
    year_published: intValue(item.yearpublished),
    min_players: intValue(item.minplayers),
    max_players: intValue(item.maxplayers),
    playing_time: intValue(item.playingtime),
    thumbnail: typeof item.thumbnail === 'string' ? item.thumbnail.trim() : null,
    categories: valuesOf('boardgamecategory'),
    mechanics: valuesOf('boardgamemechanic'),
  };
}

/** Details (players, time, categories, mechanics) for the given game ids. */
export async function fetchGameDetails(ids, token) {
  const games = [];
  for (let i = 0; i < ids.length; i += THING_BATCH_SIZE) {
    if (i > 0) await sleep(THING_BATCH_PAUSE_MS);
    const batch = ids.slice(i, i + THING_BATCH_SIZE);
    const { body } = await bggGet('thing', { id: batch.join(','), type: 'boardgame' }, token);
    for (const item of body?.items?.item ?? []) {
      if (item.type === 'boardgame') games.push(toGame(item));
    }
  }
  return games;
}

/** Owned base games of a BGG user, ready to store in public.user_games. */
export async function fetchOwnedGames(username, token) {
  const ids = await fetchOwnedGameIds(username, token);
  return ids.length ? fetchGameDetails(ids, token) : [];
}
