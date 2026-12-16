# Fahrschule Dräger App

Web-App (PWA) für die Fahrschule Dräger: Chat zwischen Fahrschülern, Fahrlehrern und Büro.
Terminbuchung folgt in Version 0.2, der Fahrsimulator später.

Technik: React + Vite (Oberfläche), Supabase (Login, Datenbank, Echtzeit-Chat), Cloudflare Workers (Hosting).
Laufende Kosten: 0 € in den Gratis-Tarifen.

## Stand: Version 0.2

- Anmeldung per E-Mail-Link (kein Passwort). Nur eingeladene Personen kommen hinein.
- Drei Rollen: Fahrschüler, Fahrlehrer, Büro.
- Chat: Schüler schreiben mit ihrem Fahrlehrer und dem Büro, Fahrlehrer mit ihren Schülern und dem Büro, das Büro mit allen.
- Zugriffsregeln in der Datenbank: Niemand sieht fremde Chats.
- Installierbar auf dem Handy („Zum Home-Bildschirm“).
- Terminbuchung (0.2): Fahrlehrer geben freie Termine frei (auch wöchentlich wiederholt), Schüler buchen selbst
  und sagen bis zur Absagefrist (Standard 24 Stunden) wieder ab. Wunschtermine laufen als Anfrage,
  der Fahrlehrer gibt einen Termin oder lehnt mit Begründung ab. Jede Buchung, Absage und Antwort
  landet automatisch auch im Chat. Ein Fahrlehrer kann nicht doppelt belegt werden.

## Einrichtung (einmalig)

### 1. Datenbank anlegen
1. Supabase öffnen → dein Projekt → links **SQL Editor** → **New query**.
2. Den kompletten Inhalt von `supabase/migrations/0001_init.sql` einfügen und **Run** klicken.
3. Neue Query, Inhalt von `supabase/migrations/0002_booking.sql` einfügen, **Run**.
   (Jede Datei nur einmal ausführen, in der Reihenfolge ihrer Nummern.)

Absagefrist und maximale Zahl offener Buchungen pro Schüler stehen in der Tabelle `settings`
(Table Editor → settings) und lassen sich dort ändern.

### 2. Anmeldung einstellen
1. **Authentication → Sign In / Providers**: „Allow new users to sign up“ **ausschalten** (nur Einladungen).
2. **Authentication → URL Configuration**: Bei „Site URL“ die spätere Adresse der App eintragen (z. B. `https://fahrschule-draeger-app.<dein-name>.workers.dev`).

### 3. Nutzer einladen
1. **Authentication → Users → Add user → Send invitation**, E-Mail-Adresse eingeben.
2. Danach unter **Table Editor → profiles** die Rolle setzen (`student`, `instructor`, `admin`) und bei Schülern in `instructor_id` die ID ihres Fahrlehrers eintragen.
3. Dich selbst als Erstes einladen und auf `admin` setzen.

### 4. Veröffentlichen mit Cloudflare (Workers)
1. Cloudflare → **Workers & Pages → Erstellen → Repository importieren** → dieses Repository wählen.
2. Projektname: `fahrschule-draeger-app` (muss so heißen wie in `wrangler.jsonc`).
3. Build-Befehl: `npm run build` · Bereitstellungsbefehl: `npx wrangler deploy` (Vorschlag so lassen).
4. **Erweiterte Einstellungen** aufklappen → **Build-Variablen** hinzufügen:
   - `VITE_SUPABASE_URL` = Project URL aus Supabase
   - `VITE_SUPABASE_ANON_KEY` = anon public key aus Supabase
5. **Bereitstellen**. Die Adresse lautet danach `https://fahrschule-draeger-app.<dein-name>.workers.dev`.
   Jede Änderung im Hauptzweig `main` wird automatisch neu veröffentlicht.
6. Variablen später ändern: Worker öffnen → **Einstellungen → Build → Build-Variablen und Geheimnisse**,
   danach unter **Bereitstellungen** neu bereitstellen.
7. Die workers.dev-Adresse in Supabase unter **Authentication → URL Configuration → Site URL** eintragen.

Den `service_role`-Schlüssel und das Datenbank-Passwort niemals in die App oder ins Repository eintragen.

## Lokal starten (optional, für Entwickler)

```bash
cp .env.example .env.local   # Werte eintragen
npm install
npm run dev
```
