// Lists every sentence of the 민방위 경보 방송 in web/stages.js, filled in the way the game fills them,
// into assets/sounds/broadcast/lines.json. Run it again after changing a broadcast line:
//   node tools/broadcast_lines.mjs
// then record the new lines with:  python tools/make_broadcast_voice.py
import { writeFileSync } from 'node:fs';
import { REGION, STAGES } from '../web/stages.js';

const lines = [];
const seen = new Set();
STAGES.forEach((s, i) => {
  const vars = { region: REGION, prev: STAGES[i - 1]?.name ?? '' };
  for (const t of [...s.alert.broadcast, ...(s.alert.after ?? [])]) {
    const text = t.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
    if (seen.has(text)) continue;
    seen.add(text);
    const file = `line_${String(lines.length + 1).padStart(2, '0')}.mp3`;
    lines.push({ file, text, recorded: false });   // make_broadcast_voice.py sets this after recording
  }
});
const out = new URL('../assets/sounds/broadcast/lines.json', import.meta.url);
writeFileSync(out, JSON.stringify({
  _comment: 'Sentences of the 민방위 경보 방송 (made by tools/broadcast_lines.mjs). The game plays file for text; lines without a file use the browser voice.',
  tts: 'Microsoft Azure AI Speech', voice: 'ko-KR-InJoonNeural', rate: '+25%', lines }, null, 1) + '\n');
console.log(`${lines.length} lines -> ${out.pathname}`);
