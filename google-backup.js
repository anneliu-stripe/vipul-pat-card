'use strict';

const {spawn} = require('child_process');
const fs = require('fs');
const path = require('path');

const root = __dirname;
const statePath = path.join(root, 'backup-doc.json');
const pay = '/usr/local/bin/pay';

function readState() {
  try {
    const parsed = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    if (parsed && typeof parsed.document_id === 'string' && parsed.document_id) return parsed;
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Google Doc backup state could not be read.');
  }
  return null;
}

function writeState(state) {
  const tmp = statePath + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, statePath);
}

function clip(value) {
  return String(value || '').trim();
}

function spreadMarkdown(page) {
  const parts = ['**' + (clip(page.title) || 'Untitled') + '**'];
  const text = clip(page.text);
  if (text) parts.push(text);
  const sender = clip(page.sender);
  if (sender) parts.push('— ' + sender);
  if (page.image) parts.push('A picture is saved with this spread.');
  return parts.join('\n\n');
}

function bookMarkdown(book) {
  return book.pages.map((page, index) => (index + 1) + '. ' + spreadMarkdown(page)).join('\n\n');
}

function changeMarkdown(book, op) {
  const when = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  let detail = 'Current book.\n\n' + bookMarkdown(book);
  if (op && op.type === 'upsert' && op.page) {
    detail = 'Updated a spread.\n\n' + spreadMarkdown(op.page);
  } else if (op && op.type === 'insert' && op.page) {
    detail = 'Added a spread.\n\n' + spreadMarkdown(op.page);
  } else if (op && op.type === 'delete') {
    detail = 'Removed “' + (clip(op.title) || 'a spread') + '”.';
  }
  return '## Revision ' + book.revision + ' · ' + when + '\n\n' + detail + '\n';
}

function callTool(name, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(pay, ['toolshed', 'call', name], {stdio: ['pipe', 'pipe', 'pipe']});
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => reject(error));
    child.on('close', (code) => {
      if (code !== 0) {
        const message = stderr
          .split('\n')
          .map((line) => line.trim())
          .filter((line) => line && !/^Calling tool /.test(line))
          .join('\n');
        reject(new Error(message || ('pay toolshed call ' + name + ' exited ' + code)));
        return;
      }
      try {
        let parsed = JSON.parse(stdout);
        if (typeof parsed === 'string') parsed = JSON.parse(parsed);
        resolve(parsed);
      } catch (error) {
        reject(new Error('Google Doc backup returned an unreadable response.'));
      }
    });
    child.stdin.end(JSON.stringify(args));
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withLock(fn) {
  const lockPath = statePath + '.lock';
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      fs.closeSync(fd);
      try {
        return await fn();
      } finally {
        fs.unlinkSync(lockPath);
      }
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      try {
        if (Date.now() - fs.statSync(lockPath).mtimeMs > 120000) fs.unlinkSync(lockPath);
      } catch (statError) {}
      await sleep(250);
    }
  }
  throw new Error('Google Doc backup is busy.');
}

let chain = Promise.resolve();

function backupChange(book, op) {
  const snapshot = {
    revision: book.revision,
    pages: book.pages.map((page) => ({
      title: page.title,
      text: page.text,
      sender: page.sender,
      image: page.image ? 'yes' : ''
    }))
  };
  const recorded = op ? {
    type: op.type,
    title: op.title || (op.page && op.page.title) || '',
    page: op.page ? {
      title: op.page.title,
      text: op.page.text,
      sender: op.page.sender,
      image: op.page.image ? 'yes' : ''
    } : null
  } : null;
  const run = chain.then(() => writeBackup(snapshot, recorded));
  chain = run.then(() => {}, () => {});
  return run;
}

async function writeBackup(book, op) {
  return withLock(() => saveBackup(book, op));
}

async function saveBackup(book, op) {
  const state = readState();
  if (!state) {
    const contents = '# A little book of big wishes\n\nBackup of the shared book. Each saved change is added here.\n\n' +
      changeMarkdown(book, null);
    const created = await callTool('create_google_drive_doc', {
      title: 'A little book of big wishes — backup',
      contents,
      content_format: 'markdown',
      pageless: true
    });
    const next = {
      document_id: created.document_id,
      document_link: created.document_link || ('https://docs.google.com/document/d/' + created.document_id),
      revision: book.revision
    };
    writeState(next);
    console.log('Google Doc backup: ' + next.document_link);
    return next;
  }
  if (state.revision === book.revision) return state;
  const missed = book.revision - state.revision > 1;
  await callTool('append_to_google_drive_doc', {
    doc_id: state.document_id,
    markdown: changeMarkdown(book, missed ? null : op),
    content_format: 'markdown'
  });
  state.revision = book.revision;
  writeState(state);
  console.log('Google Doc backup updated: ' + state.document_link);
  return state;
}

module.exports = {backupChange};

function readBookFile() {
  return JSON.parse(fs.readFileSync(path.join(root, 'book.json'), 'utf8'));
}

function startWatch() {
  let timer = null;
  fs.watch(root, (event, filename) => {
    if (filename !== 'book.json') return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        backupChange(readBookFile(), null).catch((error) => {
          console.error('Google Doc backup failed: ' + error.message);
        });
      } catch (error) {
        console.error('Google Doc backup failed: ' + error.message);
      }
    }, 400);
  });
  console.log('Watching the book for changes to back up.');
}

if (require.main === module) {
  startWatch();
  let lastError = '';
  const retry = () => {
    let book;
    try {
      book = readBookFile();
    } catch (error) {
      console.error('Google Doc backup failed: the book could not be read.');
      setTimeout(retry, 30000);
      return;
    }
    backupChange(book, null).catch((error) => {
      const message = error.message || String(error);
      if (message !== lastError) {
        lastError = message;
        console.error('Google Doc backup failed: ' + message);
      }
      setTimeout(retry, 30000);
    });
  };
  retry();
}
