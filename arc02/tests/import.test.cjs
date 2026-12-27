// Приёмка банков на искусственных сигналах. В игру они не попадают: node tests/import.test.cjs
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { spawnSync } = require('node:child_process');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arc02-')), bankFile = path.join(dir, 'bank.json');
const reset = () => fs.writeFileSync(bankFile, JSON.stringify({ sampleRate: 32000, v8: { rpm: [900], bands: [], coast: '', snaps: [] } }));
const run = (...a) => { const r = spawnSync('node', [path.join(__dirname, '../tools/import-bank.cjs'), ...a], { env: { ...process.env, ARC02_BANK: bankFile }, encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; };
const tone = (sec, hz, amp = .5) => { const n = Math.round(sec * 32000), b = Buffer.alloc(n * 2); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * hz * i / 32000) * amp * 32767), i * 2); return b; };
const wav = (pcm, rate = 32000, ch = 1) => { const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(ch, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * ch * 2, 28); h.writeUInt16LE(ch * 2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40); return Buffer.concat([h, pcm]); };
try {
  const src = path.join(dir, 'wav'); fs.mkdirSync(src);
  const w = (n, b) => fs.writeFileSync(path.join(src, n), b);
  w('a.wav', wav(tone(1, 60))); w('b.wav', wav(tone(1, 200))); w('c.wav', wav(tone(1, 90))); w('s.wav', wav(tone(.2, 100)));
  const bank = id => ({ id, layers: [{ rpm: 900, file: 'a.wav' }, { rpm: 6000, file: 'b.wav' }], coast: { file: 'c.wav', rpm: 4200 }, snaps: ['s.wav'] });
  const man = m => fs.writeFileSync(path.join(src, 'manifest.json'), JSON.stringify(m));
  // папка с WAV, понятные варианты имён
  reset(); man({ banks: [bank('RX-7'), bank('Bridge Port')] });
  let r = run(src, '--check'); assert.equal(r.code, 0, r.out); assert(!JSON.parse(fs.readFileSync(bankFile)).rx7);
  r = run(src); assert.equal(r.code, 0, r.out);
  let b = JSON.parse(fs.readFileSync(bankFile)); assert(b.rx7 && b.rx7bp && b.v8); assert.deepEqual(b.rx7.rpm, [900, 6000]); assert.equal(b.rx7.tone.coastRpm, 4200);
  // JSON и готовая сборка
  const json = path.join(dir, 'rx7.json'), html = path.join(dir, 'x.html');
  fs.writeFileSync(json, JSON.stringify({ rx7: b.rx7 })); fs.writeFileSync(html, '<script>window.DR.BANK_DATA = ' + JSON.stringify({ sampleRate: 32000, rx7bp: b.rx7bp }) + ';</script>');
  for (const [f, id] of [[json, 'rx7'], [html, 'rx7bp']]) { reset(); r = run(f); assert.equal(r.code, 0, r.out); assert(JSON.parse(fs.readFileSync(bankFile))[id]); }
  // отказы: частота, стерео, тишина, порядок оборотов, выход из папки
  const refuse = (why, re) => { reset(); const before = fs.readFileSync(bankFile, 'utf8'); r = run(src); assert.equal(r.code, 1, why); assert.match(r.out, re); assert.equal(fs.readFileSync(bankFile, 'utf8'), before, why); };
  man(bank('rx7'));
  w('a.wav', wav(tone(1, 60), 44100)); refuse('частота', /44100/);
  w('a.wav', wav(tone(1, 60), 32000, 2)); refuse('стерео', /моно/);
  w('a.wav', wav(tone(1, 60, .001))); refuse('тишина', /тишина/);
  w('a.wav', wav(tone(1, 60)));
  man({ ...bank('rx7'), layers: [{ rpm: 6000, file: 'b.wav' }, { rpm: 900, file: 'a.wav' }] }); refuse('порядок', /расти/);
  man({ ...bank('rx7'), snaps: ['../bank.json'] }); refuse('путь', /вне папки/);
  man(bank('unknown')); refuse('чужой ID', /Не нашёл/);
  console.log('приёмка банков: форматы приняты, ошибки отклонены');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
