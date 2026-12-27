'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist', 'index.html');
const src = path.join(root, 'src');
const game = path.join(src, 'game.html');
const bank = path.join(src, 'bank.json');
const marker = '/*__ARC02_AUDIO__*/';
const prefix = 'window.DR.BANK_DATA = ';
const read = filename => fs.readFileSync(filename, 'utf8');
function validate(json) {
  const data = JSON.parse(json);
  for (const key of ['v8','v12','race13','skyline','hellcat','camaro']) {
    if (!data[key]?.bands?.length || data[key].bands.length !== data[key].rpm?.length)
      throw Error('Missing or incomplete sound bank: '+key);
  }
}
if (process.argv[2] === 'split') {
  if (fs.existsSync(game) || fs.existsSync(bank)) throw Error('Source files already present. Edit src/game.html directly.');
  const html = read(dist);
  const pos = html.indexOf(prefix);
  const start = pos + prefix.length, end = html.indexOf(';', start);
  if (pos < 0 || end < 0 || html.includes(marker)) throw Error('Unexpected build format');
  const json = html.slice(start,end);
  validate(json);
  fs.mkdirSync(src,{recursive:true});
  fs.writeFileSync(bank,json,{flag:'wx'});
  fs.writeFileSync(game,html.slice(0,start)+marker+html.slice(end),{flag:'wx'});
  console.log('Created src/game.html and src/bank.json');
} else if (process.argv[2] === 'build') {
  const pieces = read(game).split(marker);
  if (pieces.length !== 2) throw Error('Expected one audio placeholder');
  const json = read(bank).trim();
  validate(json);
  if (/<\/script/i.test(json)) throw Error('Invalid inline audio data');
  fs.mkdirSync(path.dirname(dist),{recursive:true});
  fs.writeFileSync(dist,pieces[0]+json+pieces[1]);
  console.log('Built dist/index.html');
} else {
  throw Error('Usage: node tools/source.cjs split | build');
}
