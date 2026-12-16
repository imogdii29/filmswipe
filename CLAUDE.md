# FilmSwipe

TikTok-artige Web-App zum Swipen von Filmen/Serien (Apple-Design). Reines HTML/CSS/JS, kein Build.
Antworte dem Nutzer locker auf Deutsch ("Bro"), mit konkreten Klick-Anweisungen ("Du klickst …"), nicht in Ich-Perspektive.

## Wo liegt was
- Code: dieser Ordner (`C:\Users\mcdai\Desktop\APP FILME`), Git-Repo → GitHub `imogdii29/filmswipe` (Branch `main`).
- Live-App (GitHub Pages, aus `main`): https://imogdii29.github.io/filmswipe/ — der Nutzer nutzt sie als Startbildschirm-App auf dem Handy.
- Daten/Login: Supabase (`config.js`, öffentlicher publishable Key; Tabelle `public.user_state`, siehe `supabase/setup.sql`).
- `backup/` = private Bewertungen des Nutzers → niemals committen/hochladen (steht in `.gitignore`).

## Befehle des Nutzers
- **„pull“** → `git pull` (neuesten Stand von GitHub holen), kurz sagen, was neu ist.
- **„hochladen“** → Version in `index.html` hochzählen (`?v=N` bei allen Dateien), committen, `git push`. GitHub Pages aktualisiert in ~1 Min. Danach sagen: App am Handy einmal ganz schließen und neu öffnen.
- Ohne „hochladen“ nichts pushen.

## Lokal starten / testen
- Server: Preview `filmswipe` aus `.claude/launch.json` bzw. `python tools/serve.py` → http://localhost:5173 (Datei-Backup nach `backup/` nur auf localhost).
- **Nie im Konto des Nutzers testen.** Tests nur in einem eigenen neuen Browser-Tab mit eigener Origin (z. B. http://192.168.178.21:5173), nicht eingeloggt; vorher prüfen, dass `localStorage.fs_auth` leer ist. Keine echten Bewertungen ändern.
- Nach JS-Änderungen Syntax prüfen: `node -e "new Function(require('fs').readFileSync('app.js','utf8'))"`.

## Sicherheit
- Nie den Supabase service_role/secret Key, DB-Passwort oder Passwörter des Nutzers erfragen oder annehmen.
- Git-Autor ist `imogdii29@users.noreply.github.com` (lokal gesetzt) — private E-Mail nicht in Commits.
