'use strict';

const fs = require('fs');
const path = require('path');

const favicon = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#eeece2"/><path d="M7 8.5h8.2a3 3 0 0 1 1.8.6 3 3 0 0 1 1.8-.6H25v15h-6.2a3 3 0 0 0-1.8.6 3 3 0 0 0-1.8-.6H7z" fill="#798d74"/><path d="M9 11h6.2V21.5H9z" fill="#f8f3e8"/><path d="M16.8 11H23v10.5h-6.2z" fill="#f4efe3"/></svg>'
);

function buildHtml(root) {
  const common = fs.readFileSync(path.join(root, 'common.css'), 'utf8');
  const card = fs.readFileSync(path.join(root, 'card.css'), 'utf8');
  const script = fs.readFileSync(path.join(root, 'card.js'), 'utf8');
  const markup = fs.readFileSync(path.join(root, 'markup.html'), 'utf8')
    .replace('<script src="card.js"></script>', '<script>\n' + script + '\n</script>');
  return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#eeece2"><link rel="icon" href="' + favicon + '" type="image/svg+xml"><title>A little book of big wishes · For Vipul</title>\n<script>try{if(localStorage.getItem("little-wishes:night")==="1")document.documentElement.classList.add("night")}catch(e){}</script>\n<style>\n' +
    common + '\n</style>\n<style>\n' + card + '\n</style></head><body>\n' + markup + '\n</body></html>\n';
}

function cardData(root) {
  const markup = fs.readFileSync(path.join(root, 'markup.html'), 'utf8');
  const match = markup.match(/<script id="card-data" type="application\/json">([\s\S]*?)<\/script>/);
  if (!match) throw new Error('markup.html is missing #card-data');
  const data = JSON.parse(match[1]);
  if (!data || !Array.isArray(data.pages) || !data.pages.length) {
    throw new Error('card data has no pages');
  }
  return data;
}

module.exports = {buildHtml, cardData};
