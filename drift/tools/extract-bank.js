// Подключение настоящего звукового банка турбины.
//
//   node tools/extract-bank.js путь/к/turbo-live.html      — достать встроенные сэмплы из прототипа
//   node tools/extract-bank.js путь/к/папке_с_wav           — собрать из WAV: air.wav, whistle.wav,
//                                                             p0.wav … p4.wav, [blowoff.wav], [valvehiss.wav]
//   необязательно: --base-hz 1000   базовая частота петли свиста (по умолчанию 1000)
//
// Результат: assets/bank.json. После этого `node tools/build.js` встроит банк в dist/play.html,
// и игра будет брать эти звуки вместо временных процедурных (в отладке: «банк: embedded»).
'use strict';
const fs = require('fs');
const path = require('path');

const KEYS = ['air', 'whistle', 'p0', 'p1', 'p2', 'p3', 'p4', 'blowoff', 'valvehiss', 'motorHigh', 'motorLow'];
const REQUIRED = ['air', 'whistle', 'p0', 'p1', 'p2', 'p3', 'p4'];
const OUT = path.join(__dirname, '..', 'assets', 'bank.json');

function fromHtml(src) {
  const bank = {};
  for (const k of KEYS) {
    // key: "base64" | 'key': 'base64' | "key":"data:audio/...;base64,...."
    const re = new RegExp(`["']?\\b${k}\\b["']?\\s*:\\s*["'\`](?:data:[^,"'\`]*,)?([A-Za-z0-9+/=\\s]{200,})["'\`]`);
    const m = src.match(re);
    if (m) bank[k] = m[1].replace(/\s+/g, '');
  }
  const sr = src.match(/sampleRate["']?\s*[:=]\s*(\d{4,6})/);
  if (sr) bank.sampleRate = +sr[1];
  return bank;
}

// WAV → моно PCM16 LE base64 (поддерживаются PCM 16 бит и float 32 бит)
function wavToPcm16(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('не WAV');
  let p = 12, fmt = null, data = null;
  while (p + 8 <= buf.length) {
    const id = buf.toString('ascii', p, p + 4), len = buf.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { tag: buf.readUInt16LE(p + 8), ch: buf.readUInt16LE(p + 10), rate: buf.readUInt32LE(p + 12), bits: buf.readUInt16LE(p + 22) };
    if (id === 'data') data = buf.subarray(p + 8, p + 8 + len);
    p += 8 + len + (len & 1);
  }
  if (!fmt || !data) throw new Error('нет fmt/data');
  const bps = fmt.bits / 8, frames = Math.floor(data.length / (bps * fmt.ch));
  const out = Buffer.alloc(frames * 2);
  for (let i = 0; i < frames; i++) {
    let s = 0;
    for (let c = 0; c < fmt.ch; c++) {
      const o = (i * fmt.ch + c) * bps;
      if (fmt.tag === 3 && fmt.bits === 32) s += data.readFloatLE(o);
      else if (fmt.bits === 16) s += data.readInt16LE(o) / 32768;
      else if (fmt.bits === 24) s += data.readIntLE(o, 3) / 8388608;
      else if (fmt.bits === 8) s += (data[o] - 128) / 128;
      else throw new Error(`формат ${fmt.tag}/${fmt.bits} бит не поддержан`);
    }
    s = Math.max(-1, Math.min(1, s / fmt.ch));
    out.writeInt16LE(Math.round(s * 32767), i * 2);
  }
  return { b64: out.toString('base64'), rate: fmt.rate };
}

function fromDir(dir) {
  const bank = {}; let rate = null;
  for (const k of KEYS) {
    const f = path.join(dir, k + '.wav');
    if (!fs.existsSync(f)) continue;
    const w = wavToPcm16(fs.readFileSync(f));
    if (rate && w.rate !== rate) throw new Error(`${k}.wav: частота ${w.rate}, а у остальных ${rate}`);
    rate = w.rate; bank[k] = w.b64;
  }
  if (rate) bank.sampleRate = rate;
  return bank;
}

function main() {
  const args = process.argv.slice(2);
  const src = args.find(a => !a.startsWith('--'));
  if (!src) { console.error('Укажите turbo-live.html или папку с WAV.'); process.exit(2); }
  const bi = args.indexOf('--base-hz');
  const bank = fs.statSync(src).isDirectory() ? fromDir(src) : fromHtml(fs.readFileSync(src, 'utf8'));
  if (bi >= 0) bank.whistleBaseHz = +args[bi + 1];
  if (!bank.whistleBaseHz) bank.whistleBaseHz = 1000;
  if (!bank.sampleRate) bank.sampleRate = 32000;
  const missing = REQUIRED.filter(k => !bank[k]);
  for (const k of KEYS) if (bank[k]) console.log(`  ${k.padEnd(10)} ${(Buffer.from(bank[k], 'base64').length / 2 / bank.sampleRate).toFixed(3)} с`);
  if (missing.length) { console.error('Не найдены обязательные звуки: ' + missing.join(', ')); process.exit(1); }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(bank));
  console.log(`Записано ${path.relative(process.cwd(), OUT)} (${(fs.statSync(OUT).size / 1024).toFixed(0)} КБ), ${bank.sampleRate} Гц. Теперь: node tools/build.js`);
}

if (require.main === module) main();
module.exports = { fromHtml, fromDir, wavToPcm16 };
