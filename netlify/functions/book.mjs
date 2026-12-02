import {getStore} from '@netlify/blobs';
import {createRequire} from 'node:module';
import seedData from '../../lib/seed-data.js';

const require = createRequire(import.meta.url);
const {applyOp, normalizeBook, seedBook, snapshot} = require('../../lib/book.js');

const STORE = 'wishes';
const KEY = 'book';

export const config = {path: '/api/book'};

function store() {
  return getStore({name: STORE, consistency: 'strong'});
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    }
  });
}

async function current() {
  const entry = await store().getWithMetadata(KEY, {type: 'json', consistency: 'strong'});
  if (!entry || entry.data == null) return null;
  return {book: normalizeBook(entry.data), etag: entry.etag};
}

async function readBook() {
  const loaded = await current();
  if (loaded) return loaded.book;
  const book = seedBook(seedData);
  const written = await store().setJSON(KEY, book, {onlyIfNew: true});
  if (written.modified) return book;
  const again = await current();
  if (!again) throw new Error('The shared book could not be created.');
  return again.book;
}

async function commit(op, cardId) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const loaded = await current();
    const book = loaded ? loaded.book : seedBook(seedData);
    const options = loaded ? {onlyIfMatch: loaded.etag} : {onlyIfNew: true};
    if (cardId && cardId !== book.cardId) {
      return {status: 400, body: {error: 'That edit belongs to a different book.'}};
    }
    const result = applyOp(book, op);
    if (result.status !== 200) {
      return {status: result.status, body: Object.assign({error: result.error}, snapshot(book))};
    }
    const written = await store().setJSON(KEY, result.book, options);
    if (written.modified) return {status: 200, body: snapshot(result.book)};
  }
  const latest = await readBook();
  return {status: 409, body: Object.assign({error: 'That edit could not be saved.'}, snapshot(latest))};
}

export default async (req) => {
  try {
    if (req.method === 'GET') return json(200, snapshot(await readBook()));
    if (req.method !== 'POST') return json(405, {error: 'That edit could not be saved.'});
    const payload = await req.json();
    const result = await commit(payload && payload.op, payload && payload.cardId);
    return json(result.status, result.body);
  } catch (error) {
    console.error('Shared book failed: ' + (error && error.message ? error.message : error));
    return json(500, {error: 'The shared book is unreachable. Check that this card is open from the shared link.'});
  }
};
