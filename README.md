# Tunes

Browser-App (PWA) für Chrome auf Android und Safari auf dem iPhone (ab iOS 16.4): erkennt Gitarrentöne in Audiodateien, zeigt sie auf dem Griffbrett und schlägt passende Akkorde und Skalentöne vor. Läuft offline, ohne Account; alle Daten bleiben auf dem Gerät.

Am Computer (Fenster ab 900 × 540 Pixel, quer) zeigt sie den ganzen Hals auf einmal, darunter Akkorde und Vorschläge nebeneinander. Handys behalten ihre eigene Ansicht.

Beim Start wählt man einen von drei Modi:

- **Jam:** Töne, Akkorde und Tonfolgen eingeben oder eine Audiodatei laden und passende Akkorde finden.
- **Learn:** 83 Tonleitern auf dem ganzen Hals oder Position für Position, in jeder Stimmung, mit den passenden Akkorden.
- **Tabs:** Guitar-Pro- und MusicXML-Dateien oder Text-Tabs laden, eigene Tabs schreiben, abspielen und die Griffe mitlesen. Ein Songsterr-Link führt zum Lied; die Noten kommen über den offiziellen Export von Songsterr Plus in die App. Tabs sind nicht Teil der Sicherung der Aufnahmen.

## Entwickeln

Benötigt Node.js ab Version 22.12.

    npm install
    npm run dev      # Entwicklungsserver
    npm test         # Tests zu den Prüfkriterien
    npm run build    # Typprüfung und Ausgabe nach dist/
    npm run preview  # gebaute App mit Service Worker

Offline-Betrieb und Installation funktionieren nur über HTTPS oder `localhost`.

## Veröffentlichen

1. Diesen Ordner in ein GitHub-Repo `TUNES` auf den Branch `main` pushen.
2. Im Repo unter *Settings → Pages* als *Source* „GitHub Actions“ wählen.
3. Der Workflow `.github/workflows/deploy.yml` testet, baut und veröffentlicht unter `https://<name>.github.io/TUNES/`.

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `src/data/styles.json` | Stile und Skalen; neue Einträge brauchen keine Codeänderung |
| `src/data/learnScales.ts` | Tonleitern für Learn |
| `src/modes/tabs.ts`, `src/tabs-import.ts` | Modus Tabs und das Lesen von Dateien |
| `src/music/` | Noten, Skalen, Akkorde, Griffberechnung, Einrasten |
| `src/audio/` | Tonerkennung (McLeod) für Audiodateien, Wiedergabe |
| `src/storage/` | IndexedDB, Export und Import als ZIP |
| `src/ui/`, `src/main.ts` | Griffbrett, Griffbilder, Ablauf |
| `scripts/` | Service-Worker-Vorlage, App-Icons |

## Auf dem Handy prüfen

Die Tests nutzen künstliche Gitarrensignale. Mit echter Gitarre zu prüfen:

- 50 einzelne Töne über alle Saiten: mindestens 48 mit richtiger Oktave
- Wiedergabe: Punkte und Ton hörbar synchron, auch über Bluetooth
- Geladene Audiodateien nach Neustart und im Flugmodus noch da

## Fremde Bausteine

Das Lesen von Guitar Pro und MusicXML übernimmt [alphaTab](https://github.com/CoderLine/alphaTab) (Lizenz MPL-2.0, unverändert eingebunden).
