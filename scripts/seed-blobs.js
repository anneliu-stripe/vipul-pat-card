'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const {getStore} = require('@netlify/blobs');
const {normalizeBook} = require('../lib/book');

const root = path.join(__dirname, '..');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function netlifyToken() {
  const candidates = [
    path.join(os.homedir(), 'Library', 'Preferences', 'netlify', 'config.json'),
    path.join(os.homedir(), '.config', 'netlify', 'config.json')
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const config = readJson(file);
    const users = config.users || {};
    const user = users[config.userId] || Object.values(users)[0];
    const token = user && user.auth && user.auth.token;
    if (token) return token;
  }
  throw new Error('Netlify is not logged in.');
}

function untouched(book) {
  return book.revision <= 1 && book.pages.every((page, index) => {
    return index === 0 || (!String(page.text || '').trim() && !page.image);
  });
}

async function main() {
  const statePath = path.join(root, '.netlify', 'state.json');
  const siteID = process.env.NETLIFY_SITE_ID || (fs.existsSync(statePath) && readJson(statePath).siteId);
  if (!siteID) throw new Error('The Netlify site is not linked.');
  const local = normalizeBook(readJson(path.join(root, 'book.json')));
  const store = getStore({
    name: 'wishes',
    siteID,
    token: netlifyToken(),
    consistency: 'strong'
  });
  const entry = await store.getWithMetadata('book', {type: 'json', consistency: 'strong'});
  if (!entry || entry.data == null) {
    const written = await store.setJSON('book', local, {onlyIfNew: true});
    if (!written.modified) throw new Error('The shared book was created before it could be seeded.');
    console.log('Seeded the shared book at revision ' + local.revision + '.');
    return;
  }
  const remote = normalizeBook(entry.data);
  if (untouched(remote) && local.revision > remote.revision) {
    const written = await store.setJSON('book', local, {onlyIfMatch: entry.etag});
    if (!written.modified) throw new Error('The shared book changed while it was being seeded.');
    console.log('Replaced the empty book with local revision ' + local.revision + '.');
    return;
  }
  console.log('Left the shared book in place at revision ' + remote.revision + '.');
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
