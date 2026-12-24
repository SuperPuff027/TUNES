# Tunes

Browser-App (PWA) für Chrome auf Android und Safari auf dem iPhone (ab iOS 16.4): erkennt gespielte Gitarrentöne, zeigt sie auf dem Griffbrett und schlägt passende Akkorde und Skalentöne vor. Läuft offline, ohne Account; alle Daten bleiben auf dem Gerät.

## Entwickeln

Benötigt Node.js ab Version 22.12.

    npm install
    npm run dev      # Entwicklungsserver
    npm test         # Tests zu den Prüfkriterien
    npm run build    # Typprüfung und Ausgabe nach dist/
    npm run preview  # gebaute App mit Service Worker

Das Mikrofon funktioniert nur über HTTPS oder `localhost`.

## Veröffentlichen

1. Diesen Ordner in ein GitHub-Repo `TUNES` auf den Branch `main` pushen.
2. Im Repo unter *Settings → Pages* als *Source* „GitHub Actions“ wählen.
3. Der Workflow `.github/workflows/deploy.yml` testet, baut und veröffentlicht unter `https://<name>.github.io/TUNES/`.

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `src/data/styles.json` | Stile und Skalen; neue Einträge brauchen keine Codeänderung |
| `src/music/` | Noten, Skalen, Akkorde, Griffberechnung, Einrasten |
| `src/audio/` | Tonerkennung (McLeod) für Audiodateien und Mikrofon, Wiedergabe |
| `src/storage/` | IndexedDB, Export und Import als ZIP |
| `src/ui/`, `src/main.ts` | Griffbrett, Griffbilder, Ablauf |
| `scripts/` | Service-Worker-Vorlage, App-Icons |

## Auf dem Handy prüfen

Die Tests nutzen künstliche Gitarrensignale. Mit echter Gitarre zu prüfen:

- 50 einzelne Töne über alle Saiten: mindestens 48 mit richtiger Oktave
- Stille und Sprechen im Raum: keine dauerhaften Fehlnoten
- Wiedergabe: Punkte und Ton hörbar synchron, auch über Bluetooth
- Geladene Audiodateien nach Neustart und im Flugmodus noch da
