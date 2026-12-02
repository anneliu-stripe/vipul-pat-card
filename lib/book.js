'use strict';

const crypto = require('crypto');

const MAX_PAGES = 30;
const MAX_BOOK_BYTES = Math.floor(5.5 * 1024 * 1024);

function validImage(value) {
  return typeof value === 'string' &&
    (!value || /^data:image\/(png|jpeg|gif|webp|avif);base64,[a-zA-Z0-9+/=\r\n]+$/.test(value));
}

function normalizePage(page, id) {
  const next = {
    id,
    title: String(page.title || '').slice(0, 100),
    text: String(page.text || '').slice(0, 1500),
    sender: String(page.sender || '').slice(0, 100),
    image: page.image || ''
  };
  if (page.cover) next.cover = true;
  if (page.sample) next.sample = true;
  return next;
}

function validPage(page) {
  return !!page &&
    typeof page.title === 'string' && page.title.length <= 100 &&
    typeof page.text === 'string' && page.text.length <= 1500 &&
    typeof page.sender === 'string' && page.sender.length <= 100 &&
    validImage(page.image);
}

function ensureIds(pages) {
  return pages.map((page) => normalizePage(page, typeof page.id === 'string' && page.id ? page.id : crypto.randomUUID()));
}

function normalizeBook(parsed) {
  if (!parsed || !Array.isArray(parsed.pages) || !parsed.pages.length) {
    throw new Error('empty');
  }
  return {
    revision: Number.isInteger(parsed.revision) ? parsed.revision : 1,
    cardId: typeof parsed.cardId === 'string' && parsed.cardId ? parsed.cardId : 'vipul-little-book-v1',
    pages: ensureIds(parsed.pages)
  };
}

function seedBook(data) {
  if (!data || !Array.isArray(data.pages) || !data.pages.length) {
    throw new Error('card data has no pages');
  }
  return {
    revision: 1,
    cardId: typeof data.cardId === 'string' ? data.cardId : 'vipul-little-book-v1',
    pages: ensureIds(data.pages)
  };
}

function snapshot(book) {
  return {
    mode: 'shared',
    revision: book.revision,
    cardId: book.cardId,
    pages: book.pages
  };
}

function cloneBook(book) {
  return {
    revision: book.revision,
    cardId: book.cardId,
    pages: book.pages.map((page) => Object.assign({}, page))
  };
}

function applyOp(book, op) {
  if (!op || typeof op !== 'object') return { status: 400, error: 'That edit could not be saved.' };
  const next = cloneBook(book);
  let removed = null;
  if (op.type === 'upsert') {
    if (!validPage(op.page) || typeof op.page.id !== 'string' || !op.page.id) {
      return { status: 400, error: 'That edit could not be saved.' };
    }
    const index = next.pages.findIndex((page) => page.id === op.page.id);
    if (index < 0) return { status: 409, error: 'This spread was deleted in another browser.' };
    const existing = next.pages[index];
    const page = normalizePage(op.page, existing.id);
    if (existing.cover) page.cover = true;
    next.pages[index] = page;
  } else if (op.type === 'insert') {
    if (!validPage(op.page) || typeof op.page.id !== 'string' || !op.page.id) {
      return { status: 400, error: 'That spread could not be added.' };
    }
    if (next.pages.length >= MAX_PAGES) return { status: 400, error: 'The book is full.' };
    if (!next.pages.some((page) => page.id === op.page.id)) {
      const page = normalizePage(op.page, op.page.id);
      const after = next.pages.findIndex((item) => item.id === op.afterId);
      next.pages.splice(after < 0 ? next.pages.length : after + 1, 0, page);
    }
  } else if (op.type === 'delete') {
    if (typeof op.id !== 'string' || !op.id) return { status: 400, error: 'That spread could not be deleted.' };
    const index = next.pages.findIndex((page) => page.id === op.id);
    if (index === 0) return { status: 400, error: 'The cover stays in the book.' };
    if (index > 0) {
      removed = next.pages[index];
      next.pages.splice(index, 1);
    }
  } else {
    return { status: 400, error: 'That edit could not be saved.' };
  }
  if (Buffer.byteLength(JSON.stringify(next)) > MAX_BOOK_BYTES) {
    return { status: 400, error: 'That picture makes the book too large to share. Please choose a smaller image.' };
  }
  next.revision += 1;
  return { status: 200, book: next, removed };
}

module.exports = {
  MAX_PAGES,
  MAX_BOOK_BYTES,
  normalizeBook,
  seedBook,
  snapshot,
  applyOp
};
