// Hier einmal deinen TMDB-Schlüssel eintragen – dann muss ihn in der App niemand mehr eingeben.
// Kostenlos: Konto auf themoviedb.org anlegen → Einstellungen → API → "API-Schlüssel" oder "API-Lesezugriffstoken" kopieren.
// Beispiel: window.TMDB_KEY = 'abc123...';
window.TMDB_KEY = '8fa1123aa36f98807065ee6fa4e3070d';

// IMDb-Noten in der Live-App: kostenlosen Schlüssel auf omdbapi.com/apikey.aspx holen („FREE“, 1.000 Abfragen am Tag), den Link in der Mail
// anklicken und den Schlüssel hier eintragen. Ohne Schlüssel gibt es die Noten nur dort, wo JustWatch antwortet (lokal am PC).
window.OMDB_KEY = 'dfc3e243';

// Konten & Cloud-Speicher (Supabase, kostenlos): Projekt anlegen auf supabase.com →
// SQL aus supabase/setup.sql einmal im „SQL Editor“ ausführen →
// Project Settings → API: „Project URL“ und den öffentlichen „anon public“-Schlüssel hier eintragen.
// (Der anon-Schlüssel darf öffentlich sein – jeder sieht trotzdem nur seine eigenen Daten.)
window.SUPABASE_URL = 'https://aowopafixclesrteayse.supabase.co';
window.SUPABASE_KEY = 'sb_publishable_qFKdv1h-wOLIuCLM78ZXyg_D5UiF0uP';
/* Registrierung mit 6-stelligem Code aus der E-Mail. Erst auf true stellen, wenn in Supabase der eigene Absender (SMTP),
   die Code-Länge 6 und die Mail-Vorlage (supabase/email-code.html) eingetragen sind – sonst kommt kein Code an. */
window.EMAIL_CODE = true;
