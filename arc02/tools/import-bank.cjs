// Приёмка нового звукового банка мотора. Зависимостей нет, нужен Node.js 18+.
//   node tools/import-bank.cjs <файл.json | сборка.html | папка с manifest.json и WAV> [--check]
// --check только проверяет, src/bank.json не меняется. Формат описан в tools/BANK_FORMAT.md.
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const BANK = process.env.ARC02_BANK || path.join(__dirname, '..', 'src', 'bank.json');
const RATE = 32000;
const ALIAS = {
  rx7: ['rx7', 'rx7fd', 'rx7stock', '13b', '13brew', 'rotary', 'rx713b', 'rx7stockport'],
  rx7bp: ['rx7bp', 'bridgeport', 'rx7bridgeport', 'rx7bridge', '13bbridgeport', 'bp', '13bbp'],
  i16: ['i16', '16', '16dohc', 'i4', 'inline4', 'four16', 'motor16'],
};
const idOf = name => { const n = String(name).toLowerCase().replace(/[^a-z0-9]/g, ''); return Object.keys(ALIAS).find(k => ALIAS[k].includes(n)) || null; };

function readWav(file) {
  const b = fs.readFileSync(file), name = path.basename(file);
  if (b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE') throw Error(name + ': это не WAV');
  let fmt = null, data = null;
  for (let p = 12; p + 8 <= b.length;) {
    const id = b.toString('latin1', p, p + 4), n = b.readUInt32LE(p + 4), at = p + 8;
    if (id === 'fmt ') fmt = { tag: b.readUInt16LE(at), ch: b.readUInt16LE(at + 2), rate: b.readUInt32LE(at + 4), bits: b.readUInt16LE(at + 14), sub: n >= 26 ? b.readUInt16LE(at + 24) : 0 };
    if (id === 'data') data = b.subarray(at, Math.min(at + n, b.length));
    p = at + n + (n & 1);
  }
  if (!fmt || !data) throw Error(name + ': нет блока fmt или data');
  if (!(fmt.tag === 1 || (fmt.tag === 0xFFFE && fmt.sub === 1)) || fmt.bits !== 16) throw Error(`${name}: нужен PCM 16 бит, получено ${fmt.bits} бит, код ${fmt.tag}`);
  if (fmt.rate !== RATE) throw Error(`${name}: нужно ${RATE} Гц, получено ${fmt.rate}`);
  if (fmt.ch !== 1) throw Error(`${name}: нужно моно, получено каналов: ${fmt.ch}`);
  return Buffer.from(data).toString('base64');
}

function fromFolder(dir) {
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')), out = {};
  for (const b of m.banks || [m]) {
    if (b.sampleRate && b.sampleRate !== RATE) throw Error(`${b.id}: sampleRate должен быть ${RATE}`);
    const inside = f => { const p = path.resolve(dir, typeof f === 'string' ? f : f.file); if (!p.startsWith(path.resolve(dir) + path.sep)) throw Error('Файл вне папки банка: ' + p); return readWav(p); };
    const layers = b.layers || b.bands.map((file, i) => ({ file, rpm: b.rpm[i] }));
    const tone = Object.assign({}, b.tone);
    if (b.coast && b.coast.rpm && !tone.coastRpm) tone.coastRpm = b.coast.rpm;
    out[b.id] = { rpm: layers.map(l => l.rpm), bands: layers.map(inside), coast: inside(b.coast), snaps: (b.snaps || []).map(inside) };
    if (Object.keys(tone).length) out[b.id].tone = tone;
  }
  return out;
}
function fromHtml(file) {
  const h = fs.readFileSync(file, 'utf8'), pre = 'window.DR.BANK_DATA = ', a = h.indexOf(pre);
  if (a < 0) throw Error('В HTML нет BANK_DATA');
  return JSON.parse(h.slice(a + pre.length, h.indexOf(';', a + pre.length)));
}

function check(id, bank, known) {
  const err = [], warn = [];
  const pcm = (s, name, min, max, loop) => {
    if (typeof s !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) { err.push(name + ': нет данных base64'); return; }
    const b = Buffer.from(s, 'base64'), n = b.length >> 1, sec = n / RATE;
    if (b.length & 1) err.push(name + ': нечётное число байт');
    if (sec < min || sec > max) err.push(`${name}: длина ${sec.toFixed(2)} с, нужно ${min}–${max}`);
    let peak = 0, sum = 0, dc = 0, clip = 0;
    for (let i = 0; i < n; i++) { const v = b.readInt16LE(i * 2) / 32768, a = Math.abs(v); if (a > peak) peak = a; if (a > .9995) clip++; sum += v * v; dc += v; }
    if (peak < .03) err.push(`${name}: почти тишина, пик ${peak.toFixed(3)}`);
    if (clip > n * .0005) warn.push(`${name}: перегруз, ${clip} отсчётов на пределе`);
    if (Math.abs(dc / n) > .02) warn.push(`${name}: постоянная составляющая ${(dc / n).toFixed(3)}`);
    if (loop) { const j = Math.abs(b.readInt16LE(0) - b.readInt16LE((n - 1) * 2)) / 32768; if (j > .25) warn.push(`${name}: скачок на стыке петли ${j.toFixed(2)}, будет щелчок`); }
    const hash = crypto.createHash('sha1').update(b).digest('hex');
    if (known.has(hash) && known.get(hash) !== id) warn.push(`${name}: запись совпадает с банком ${known.get(hash)}`);
    return Math.sqrt(sum / n);
  };
  const { rpm, bands, coast, snaps } = bank;
  if (!Array.isArray(rpm) || !Array.isArray(bands) || rpm.length < 2 || rpm.length !== bands.length) err.push('rpm и bands должны быть одной длины, минимум по 2');
  else {
    rpm.forEach((r, i) => { if (!(r > 300 && r < 15000) || (i && r <= rpm[i - 1])) err.push('rpm: значения должны расти, сейчас ' + rpm.join(', ')); });
    const rms = bands.map((b, i) => pcm(b, `bands[${i}] ${rpm[i]} об/мин`, .25, 15, true)).filter(Boolean);
    if (rms.length && Math.max(...rms) / Math.min(...rms) > 4) warn.push('громкость слоёв отличается больше чем в 4 раза');
  }
  pcm(coast, 'coast', .25, 15, true);
  if (!Array.isArray(snaps) || !snaps.length) err.push('snaps: нужен хотя бы один хлопок выхлопа'); else snaps.forEach((x, i) => pcm(x, `snaps[${i}]`, .02, 3));
  return { err: [...new Set(err)], warn };
}

function main() {
  const args = process.argv.slice(2), only = args.includes('--check'), input = args.find(a => !a.startsWith('--'));
  if (!input) throw Error('Укажи файл или папку: node tools/import-bank.cjs <путь> [--check]');
  let data = fs.statSync(input).isDirectory() ? fromFolder(input) : /\.html?$/i.test(input) ? fromHtml(input) : JSON.parse(fs.readFileSync(input, 'utf8'));
  if (data.banks && !Array.isArray(data.banks)) data = data.banks;
  if (data.id && data.bands) data = { [data.id]: data };
  if (data.sampleRate && data.sampleRate !== RATE) throw Error('sampleRate должен быть ' + RATE);
  const bank = JSON.parse(fs.readFileSync(BANK, 'utf8')), known = new Map();
  for (const [k, v] of Object.entries(bank)) if (v && v.bands) for (const s of [...v.bands, v.coast, ...(v.snaps || [])]) if (typeof s === 'string') known.set(crypto.createHash('sha1').update(Buffer.from(s, 'base64')).digest('hex'), k);
  let found = 0, bad = 0;
  for (const [name, v] of Object.entries(data)) {
    const id = idOf(name);
    if (!id || !v || !v.bands) continue;
    found++;
    const { err, warn } = check(id, v, known);
    console.log(`${name} → ${id}: слоёв ${v.bands && v.bands.length}, ${v.rpm && v.rpm.join(' / ')} об/мин`);
    warn.forEach(w => console.log('  внимание: ' + w)); err.forEach(e => console.log('  ошибка: ' + e));
    if (err.length) { bad++; continue; }
    const clean = { rpm: v.rpm, bands: v.bands, coast: v.coast, snaps: v.snaps };
    if (v.tone) clean.tone = v.tone;
    bank[id] = clean;
  }
  if (!found) throw Error('Не нашёл банков rx7, rx7bp или i16. Ключи в файле: ' + Object.keys(data).slice(0, 20).join(', '));
  if (bad) throw Error('Банк не принят, src/bank.json не изменён');
  if (only) return console.log('Проверка пройдена, файл не изменён');
  fs.writeFileSync(BANK, JSON.stringify(bank));
  console.log('Записано в ' + path.relative(process.cwd(), BANK) + '. Дальше: node tools/source.cjs build');
}
try { main(); } catch (e) { console.error(String(e.message || e)); process.exit(1); }
