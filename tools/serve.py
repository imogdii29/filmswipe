"""Lokaler Server für FilmSwipe: wie python -m http.server, aber ohne Browser-Cache,
damit Änderungen sofort sichtbar sind.

Zusätzlich: Sicherung deiner Daten als Datei auf dem PC (Ordner backup/),
damit nichts verloren geht, wenn der Browser seinen Speicher leert.
  GET  /api/backup  -> letzte Sicherung
  POST /api/backup  -> neue Sicherung (die letzten 30 Stände bleiben erhalten)
Nur von diesem PC aus erreichbar."""
import http.server, sys, os, json, time, glob
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
os.chdir(ROOT)
BK = os.path.join(ROOT, 'backup')
os.makedirs(BK, exist_ok=True)
LATEST = os.path.join(BK, 'fs_state.json')

class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def _local(self):
        return self.client_address[0] in ('127.0.0.1', '::1')

    def do_GET(self):
        if self.path.startswith('/backup'):      # Sicherungsdateien nie ausliefern
            self.send_error(403); return
        if self.path.startswith('/api/backup'):
            if not self._local(): self.send_error(403); return
            body = open(LATEST, 'rb').read() if os.path.exists(LATEST) else b'null'
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers(); self.wfile.write(body); return
        super().do_GET()

    def do_POST(self):
        if not self.path.startswith('/api/backup') or not self._local():
            self.send_error(403); return
        n = int(self.headers.get('Content-Length') or 0)
        if n <= 0 or n > 20_000_000: self.send_error(400); return
        raw = self.rfile.read(n)
        try: json.loads(raw)
        except Exception: self.send_error(400); return
        tmp = LATEST + '.tmp'
        open(tmp, 'wb').write(raw); os.replace(tmp, LATEST)
        # stündlicher Verlauf, die letzten 30 behalten
        hist = os.path.join(BK, time.strftime('fs_state_%Y-%m-%d_%H.json'))
        open(hist, 'wb').write(raw)
        for old in sorted(glob.glob(os.path.join(BK, 'fs_state_*.json')))[:-30]:
            try: os.remove(old)
            except OSError: pass
        self.send_response(204); self.end_headers()

    def log_message(self, *a): pass

port = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
http.server.ThreadingHTTPServer(('', port), H).serve_forever()
