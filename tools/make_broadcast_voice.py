"""Record the 민방위 경보 방송 lines with Microsoft Azure AI Speech neural TTS (one mp3 per sentence).

Uses the official Azure AI Speech REST API (free F0 tier is enough: about 3,000 characters here,
the free tier allows 500,000 per month). Only the Python standard library is needed.

    1. Azure portal -> create a "Speech" resource (pricing tier Free F0), open "Keys and Endpoint"
    2. Put the key and region in environment variables (never commit the key):
         PowerShell:  $env:AZURE_SPEECH_KEY = "..." ; $env:AZURE_SPEECH_REGION = "koreacentral"
         bash:        export AZURE_SPEECH_KEY=... AZURE_SPEECH_REGION=koreacentral
    3. python tools/make_broadcast_voice.py            # only lines that have no file yet
       python tools/make_broadcast_voice.py --force    # record every line again

Reads assets/sounds/broadcast/lines.json (made by tools/broadcast_lines.mjs) and writes the mp3 files
next to it. The voice and speed come from lines.json ("voice", "rate"); --voice / --rate override them, e.g.
    python tools/make_broadcast_voice.py --force --voice ko-KR-HyunsuNeural --rate +20%
The game adds the loudspeaker sound itself (alerts.js), so the files stay clean.
"""
import argparse
import json
import os
import shutil
import ssl
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent.parent / 'assets' / 'sounds' / 'broadcast'
FORMAT = 'audio-24khz-48kbitrate-mono-mp3'


def ssml(text, voice, rate):
    return (f"<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='ko-KR'>"
            f"<voice name='{voice}'><prosody rate='{rate}'>{escape(text)}</prosody></voice></speak>")


def tls_context():
    """Trust the Windows certificate store too, so it works behind antivirus/school HTTPS inspection."""
    ctx = ssl.create_default_context()
    if hasattr(ssl, 'enum_certificates'):
        for store in ('ROOT', 'CA'):
            try:
                certs = ssl.enum_certificates(store)
            except OSError:
                continue
            for cert, enc, _ in certs:
                if enc == 'x509_asn':
                    try:
                        ctx.load_verify_locations(cadata=cert)
                    except ssl.SSLError:
                        pass
    return ctx


def synthesize_curl(url, body, headers):
    """Fallback: Windows' own curl.exe checks certificates with the Windows store."""
    system = Path(os.environ.get('SystemRoot', r'C:\Windows')) / 'System32' / 'curl.exe'   # not an MSYS/Git curl
    curl = str(system) if system.exists() else shutil.which('curl')
    if not curl:
        return None
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        (tmp / 'body.xml').write_bytes(body)
        (tmp / 'headers.txt').write_text(''.join(f'{k}: {v}\n' for k, v in headers.items()), encoding='utf-8')
        out = tmp / 'out.mp3'
        r = subprocess.run([curl, '-sS', '--fail-with-body', '-X', 'POST', url, '-H', '@' + str(tmp / 'headers.txt'),
                            '--data-binary', '@' + str(tmp / 'body.xml'), '-o', str(out)], capture_output=True, text=True)
        if r.returncode != 0:
            sys.exit(f'curl failed ({r.returncode}): {r.stderr.strip()} {out.read_text(errors="replace")[:300] if out.exists() else ""}')
        return out.read_bytes()


CTX = tls_context()
USE_CURL = False


def synthesize(text, voice, rate, key, region):
    global USE_CURL
    url = f'https://{region}.tts.speech.microsoft.com/cognitiveservices/v1'
    body = ssml(text, voice, rate).encode('utf-8')
    headers = {
        'Ocp-Apim-Subscription-Key': key,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': FORMAT,
        'User-Agent': 'broadcast-voice',
    }
    if USE_CURL:
        return synthesize_curl(url, body, headers)
    req = urllib.request.Request(url, data=body, headers=headers)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=30, context=CTX) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 429 and attempt < 3:      # free tier rate limit: wait and try again
                time.sleep(2 ** attempt * 2)
                continue
            if e.code in (401, 403):
                sys.exit(f'Azure refused the key ({e.code}). Check AZURE_SPEECH_KEY and AZURE_SPEECH_REGION.')
            raise
        except urllib.error.URLError as e:
            if isinstance(e.reason, ssl.SSLCertVerificationError):
                print('Python could not check the certificate; using curl.exe instead.')
                USE_CURL = True
                data = synthesize_curl(url, body, headers)
                if data is not None:
                    return data
            raise


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--voice')
    ap.add_argument('--rate')
    args = ap.parse_args()
    key, region = os.environ.get('AZURE_SPEECH_KEY'), os.environ.get('AZURE_SPEECH_REGION')
    if not key or not region:
        sys.exit('Set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION first (see the top of this file).')
    data = json.loads((HERE / 'lines.json').read_text(encoding='utf-8'))
    voice = args.voice or data['voice']
    rate = args.rate or data['rate']
    for line in data['lines']:
        out = HERE / line['file']
        if out.exists() and not args.force:
            continue
        out.write_bytes(synthesize(line['text'], voice, rate, key, region))
        print(f"{line['file']}  {line['text']}")
    for line in data['lines']:              # the game loads only lines marked as recorded
        line['recorded'] = (HERE / line['file']).exists()
    data['voice'], data['rate'] = voice, rate
    data['tts'] = 'Microsoft Azure AI Speech'
    (HERE / 'lines.json').write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
    print(f'done: Azure AI Speech {voice} {rate}')


if __name__ == '__main__':
    main()
