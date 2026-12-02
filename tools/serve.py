"""Local server for the three.js track that never lets the browser keep old files.

`python -m http.server` sends no Cache-Control header, so Chrome may keep using a cached copy of
a .js module for a while after `git pull` (the page looks new but plays the old code).
This server sends `Cache-Control: no-store` with every file.

    python tools/serve.py          # then open http://localhost:8000/web/
    python tools/serve.py 8123     # another port
"""
import functools
import http.server
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # the folder with web/ and assets/


class NoCache(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml'}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    handler = functools.partial(NoCache, directory=ROOT)
    with http.server.ThreadingHTTPServer(('', port), handler) as httpd:
        print(f'http://localhost:{port}/web/  (Ctrl+C to stop)')
        httpd.serve_forever()
