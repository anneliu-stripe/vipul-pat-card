'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');

const {backupChange} = require('./google-backup');
const {applyOp, normalizeBook, seedBook, snapshot} = require('./lib/book');
const {buildHtml, cardData} = require('./lib/build');

const root = __dirname;
const htmlPath = path.join(root, 'index.html');
const bookPath = path.join(root, 'book.json');

fs.writeFileSync(htmlPath, buildHtml(root));
const MAX_BODY = 48 * 1024 * 1024;

function readBook() {
  try {
    return normalizeBook(JSON.parse(fs.readFileSync(bookPath, 'utf8')));
  } catch (error) {
    if (error.code !== 'ENOENT' && error.message !== 'empty') {
      console.error('book.json could not be read; starting from the card seed.');
    }
    const initial = seedBook(cardData(root));
    writeBook(initial);
    return initial;
  }
}

function writeBook(book) {
  const tmp = bookPath + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(book));
  fs.renameSync(tmp, bookPath);
}

let book = readBook();
let chain = Promise.resolve();

function withBook(fn) {
  const run = chain.then(fn, fn);
  chain = run.then(() => {}, () => {});
  return run;
}

function persist(op) {
  const result = applyOp(book, op);
  if (result.status !== 200) return result;
  book = result.book;
  writeBook(book);
  const recorded = result.removed ? {type: 'delete', title: result.removed.title} : op;
  backupChange(book, recorded).catch((error) => {
    console.error('Google Doc backup failed: ' + error.message);
  });
  return { status: 200, body: snapshot(book) };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY) {
        reject(Object.assign(new Error('too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function send(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload)
  });
  res.end(payload);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/book' && req.method === 'GET') {
    send(res, 200, snapshot(book));
    return;
  }
  if (url.pathname === '/api/book' && req.method === 'POST') {
    try {
      const raw = await readBody(req);
      const payload = JSON.parse(raw);
      if (payload.cardId && payload.cardId !== book.cardId) {
        send(res, 400, { error: 'That edit belongs to a different book.' });
        return;
      }
      const result = await withBook(() => persist(payload.op));
      if (result.status === 200) send(res, 200, result.body);
      else send(res, result.status, Object.assign({ error: result.error }, snapshot(book)));
    } catch (error) {
      send(res, error.status || 400, { error: 'That edit could not be saved.' });
    }
    return;
  }
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store'
    });
    fs.createReadStream(htmlPath).pipe(res);
    return;
  }
  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

const port = Number(process.env.PORT) || 8787;
server.listen(port, '127.0.0.1', () => {
  console.log('APP_READY');
  console.log('Shared book: http://127.0.0.1:' + port);
  backupChange(book, null).catch((error) => {
    console.error('Google Doc backup failed: ' + error.message);
  });
});
