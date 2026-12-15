#!/usr/bin/env node
/* tools/build.js — Validación de sintaxis e integridad estática para PokéBoss (Vercel / Node) */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');

function walkJs(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkJs(full));
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

const jsFiles = walkJs(path.join(root, 'js'));
for (const file of jsFiles) {
  const rel = path.relative(root, file);
  const src = fs.readFileSync(file, 'utf8');
  new vm.Script(src, { filename: rel });
}

for (const html of ['index.html', 'dev.html']) {
  const p = path.join(root, html);
  if (!fs.existsSync(p)) throw new Error(`Missing ${html}`);
  const body = fs.readFileSync(p, 'utf8');
  if (!body.includes('id="scr-boss-hub"') || !body.includes('id="scr-reward"')) {
    throw new Error(`${html} missing core PokéBoss containers`);
  }
}

console.log(`[PokéBoss build] Verified ${jsFiles.length} JS files and HTML bundles cleanly.`);
