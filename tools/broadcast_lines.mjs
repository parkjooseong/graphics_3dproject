// Lists every sentence of the 민방위 경보 방송 in web/stages.js, filled in the way the game fills them,
// into assets/sounds/broadcast/lines.json. Run it again after changing a broadcast line:
//   node tools/broadcast_lines.mjs
// then record the new lines with:  python tools/make_broadcast_voice.py
// A sentence that is already in lines.json keeps its file, so only new sentences need recording
// (make_broadcast_voice.py skips files that exist). New sentences get the next free numbers;
// sentences no longer used are dropped from the list (their mp3 files can be deleted).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { REGION, STAGES } from '../web/stages.js';

const out = new URL('../assets/sounds/broadcast/lines.json', import.meta.url);
const old = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : { lines: [] };
const fileOf = new Map(old.lines.map((l) => [l.text, l]));
const used = new Set(old.lines.map((l) => l.file));
let next = 1;
const newFile = () => {
  let f;
  do f = `line_${String(next++).padStart(2, '0')}.mp3`; while (used.has(f));
  used.add(f);
  return f;
};
const lines = [];
const seen = new Set();
STAGES.forEach((s, i) => {
  const vars = { region: REGION, prev: STAGES[i - 1]?.name ?? '' };
  for (const t of [...s.alert.broadcast, ...(s.alert.after ?? []), ...(s.alert.remind ?? [])]) {
    const text = t.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
    if (seen.has(text)) continue;
    seen.add(text);
    const known = fileOf.get(text);
    // make_broadcast_voice.py sets recorded after recording
    lines.push(known ? { file: known.file, text, recorded: known.recorded } : { file: newFile(), text, recorded: false });
  }
});
writeFileSync(out, JSON.stringify({
  _comment: 'Sentences of the 민방위 경보 방송 (made by tools/broadcast_lines.mjs). The game plays file for text; lines without a file use the browser voice.',
  tts: 'Microsoft Azure AI Speech', voice: 'ko-KR-InJoonNeural', rate: '+25%', lines }, null, 1) + '\n');
const gone = old.lines.filter((l) => !seen.has(l.text)).map((l) => l.file);
const fresh = lines.filter((l) => !l.recorded).map((l) => l.file);
console.log(`${lines.length} lines -> ${out.pathname}`);
if (fresh.length) console.log(`to record: ${fresh.join(' ')}`);
if (gone.length) console.log(`no longer used: ${gone.join(' ')}`);
