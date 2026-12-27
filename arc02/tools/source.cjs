'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist', 'index.html');
const src = path.join(root, 'src');
const game = path.join(src, 'game.html');
const bank = path.join(src, 'bank.json');
const marker = '/*__ARC02_AUDIO__*/';
// Three.js для гаража хранится отдельно, чтобы src/game.html оставался читаемым.
const three = path.join(src, 'vendor', 'three.min.js');
const threeMarker = '/*__ARC02_THREE__*/', threeOpen = '<script id="lib-three">';
const prefix = 'window.DR.BANK_DATA = ';
// Код игры лежит в src/modules по одному файлу на раздел. В game.html на месте
// раздела стоит строка /*__MODULE__ имя.js*/, порядок строк задаёт порядок загрузки.
const modules = path.join(src, 'modules');
const slot = /^\/\*__MODULE__ ([a-z0-9-]+\.js)\*\/$/gm;
const head = name => '// ---- '+name+' ----\n';
const read = filename => fs.readFileSync(filename, 'utf8');
function assemble() {
  const used = [];
  const page = read(game).replace(slot, (_, name) => {
    const code = read(path.join(modules,name)).trimEnd();
    if (/<\/?script/i.test(code)) throw Error('Script tag inside '+name);
    used.push(name);
    return head(name)+code+'\n';
  });
  const extra = fs.readdirSync(modules).filter(f => f.endsWith('.js') && !used.includes(f));
  if (!used.length || extra.length) throw Error('Modules without a slot in game.html: '+extra.join(', '));
  return page;
}
function validate(json) {
  const data = JSON.parse(json);
  for (const key of ['v8','v12','race13','skyline','hellcat','camaro']) {
    if (!data[key]?.bands?.length || data[key].bands.length !== data[key].rpm?.length)
      throw Error('Missing or incomplete sound bank: '+key);
  }
  for (const key of ['rx7','rx7bp','i16'])
    if (data[key] && (!data[key].bands?.length || data[key].bands.length !== data[key].rpm?.length || !data[key].coast))
      throw Error('Incomplete sound bank: '+key);
}
module.exports = { assemble, script: () => assemble().replace(marker,'null').split('<script>')[1].split('</script>')[0] };
if (require.main !== module) { /* подключён тестами */ }
else if (process.argv[2] === 'split') {
  if (fs.existsSync(game) || fs.existsSync(bank)) throw Error('Source files already present. Edit src/modules directly.');
  const html = read(dist);
  const pos = html.indexOf(prefix);
  const start = pos + prefix.length, end = html.indexOf(';', start);
  if (pos < 0 || end < 0 || html.includes(marker)) throw Error('Unexpected build format');
  const json = html.slice(start,end);
  validate(json);
  fs.mkdirSync(src,{recursive:true});
  fs.writeFileSync(bank,json,{flag:'wx'});
  let page = html.slice(0,start)+marker+html.slice(end);
  const t0 = page.indexOf(threeOpen);
  if (t0 >= 0) {
    const a = t0+threeOpen.length, b = page.indexOf('</script>',a);
    if (!fs.existsSync(three)) { fs.mkdirSync(path.dirname(three),{recursive:true}); fs.writeFileSync(three,page.slice(a,b)); }
    page = page.slice(0,a)+threeMarker+page.slice(b);
  }
  fs.mkdirSync(modules,{recursive:true});
  const bits = page.split(/^\/\/ ---- ([a-z0-9-]+\.js) ----\n/m);
  for (let i=1;i<bits.length;i+=2) {
    const cut = bits[i+1].indexOf('</script>');
    const code = cut < 0 ? bits[i+1] : bits[i+1].slice(0,cut), tail = cut < 0 ? '' : bits[i+1].slice(cut);
    fs.writeFileSync(path.join(modules,bits[i]),code.trim()+'\n',{flag:'wx'});
    bits[0] += '/*__MODULE__ '+bits[i]+'*/\n'+tail;
  }
  fs.writeFileSync(game,bits[0],{flag:'wx'});
  console.log('Created src/game.html, src/modules and src/bank.json');
} else if (process.argv[2] === 'build') {
  const pieces = assemble().split(marker);
  if (pieces.length !== 2) throw Error('Expected one audio placeholder');
  const json = read(bank).trim();
  validate(json);
  if (/<\/script/i.test(json)) throw Error('Invalid inline audio data');
  fs.mkdirSync(path.dirname(dist),{recursive:true});
  const lib = read(three).trim();
  if (/<\/?script/i.test(lib)) throw Error('Invalid inline library');
  const page = (pieces[0]+json+pieces[1]).split(threeMarker);
  if (page.length !== 2) throw Error('Expected one three.js placeholder');
  fs.writeFileSync(dist,page[0]+lib+page[1]);
  console.log('Built dist/index.html');
} else {
  throw Error('Usage: node tools/source.cjs split | build');
}
