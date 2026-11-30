"""Record the 민방위 경보 방송 lines with a neural Korean voice (one mp3 per sentence).

    pip install edge-tts
    python tools/make_broadcast_voice.py            # only lines that have no file yet
    python tools/make_broadcast_voice.py --force    # record every line again

Reads assets/sounds/broadcast/lines.json (made by tools/broadcast_lines.mjs) and writes the mp3 files
next to it. edge-tts uses the online Microsoft Edge "read aloud" voices (needs internet). The voice
and speed come from lines.json ("voice", "rate"); --voice / --rate override them, e.g.
    python tools/make_broadcast_voice.py --force --voice ko-KR-HyunsuMultilingualNeural --rate +20%
The game adds the loudspeaker sound itself (alerts.js), so the files stay clean.
"""
import argparse
import asyncio
import json
from pathlib import Path

import edge_tts

HERE = Path(__file__).resolve().parent.parent / 'assets' / 'sounds' / 'broadcast'


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--voice')
    ap.add_argument('--rate')
    args = ap.parse_args()
    data = json.loads((HERE / 'lines.json').read_text(encoding='utf-8'))
    voice = args.voice or data['voice']
    rate = args.rate or data['rate']
    for line in data['lines']:
        out = HERE / line['file']
        if out.exists() and not args.force:
            continue
        await edge_tts.Communicate(line['text'], voice, rate=rate).save(str(out))
        print(f"{line['file']}  {line['text']}")
    for line in data['lines']:              # the game loads only lines marked as recorded
        line['recorded'] = (HERE / line['file']).exists()
    data['voice'], data['rate'] = voice, rate
    (HERE / 'lines.json').write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
    print(f'done: {voice} {rate}')


if __name__ == '__main__':
    asyncio.run(main())
