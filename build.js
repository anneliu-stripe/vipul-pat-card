'use strict';

const fs = require('fs');
const path = require('path');

const {buildHtml, cardData} = require('./lib/build');

const root = __dirname;
const html = buildHtml(root);
fs.mkdirSync(path.join(root, 'public'), {recursive: true});
fs.writeFileSync(path.join(root, 'public', 'index.html'), html);
fs.writeFileSync(path.join(root, 'index.html'), html);
fs.writeFileSync(
  path.join(root, 'lib', 'seed-data.js'),
  'export default ' + JSON.stringify(cardData(root)) + ';\n'
);
