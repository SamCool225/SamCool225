#!/usr/bin/env node
// Сборка автономного play.html: стили, скрипты и звуковой банк встраиваются в один файл.
// Запуск: node tools/build.js
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const ORDER = ['config.js', 'boost.js', 'powertrain.js', 'car.js', 'world.js', 'soundbank.js', 'audio.js', 'input.js', 'render.js', 'ui.js', 'main.js'];

let html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(SRC, 'style.css'), 'utf8');
html = html.replace('/*STYLE*/', () => css);

const parts = [];
// эталонный звуковой банк, если он извлечён tools/extract-bank.js
const bankFile = path.join(ROOT, 'assets', 'bank.json');
let bankNote = 'временный процедурный банк';
if (fs.existsSync(bankFile)) {
  const bank = JSON.parse(fs.readFileSync(bankFile, 'utf8'));
  parts.push('window.DR = window.DR || {}; window.DR.BANK_DATA = ' + JSON.stringify(bank) + ';');
  bankNote = 'эталонный банк (' + Object.keys(bank).filter(k => typeof bank[k] === 'string').join(', ') + ')';
}
for (const f of ORDER) {
  const code = fs.readFileSync(path.join(SRC, f), 'utf8');
  if (code.includes('</script')) throw new Error(f + ' содержит </script');
  parts.push('// ---- ' + f + ' ----\n' + code);
}
const scripts = '<script>\n' + parts.join('\n') + '\n</script>';
html = html.replace('<!--SCRIPTS-->', () => scripts);

const outDir = path.join(ROOT, 'dist');
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, 'play.html');
fs.writeFileSync(out, html);
console.log('Собрано:', path.relative(process.cwd(), out), (html.length / 1024).toFixed(1) + ' КБ,', bankNote);
