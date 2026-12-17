# Velvet Royale

Begehbares First-Person-Casino mit virtuellen Chips. Spiele gemeinsam Blackjack und Roulette, probiere die Spielautomaten aus oder besuche die Bar.

## Lokal starten

Du brauchst Node.js ab Version 22.13.

```sh
npm start
```

Öffne anschließend [localhost:8787](http://localhost:8787). Die Spielstände liegen in einer lokalen SQLite-Datenbank in `data/`.

Mit WASD läufst du, mit E setzt du dich oder stehst auf. An den Blackjack- und Roulette-Tischen schaltet T zwischen Sitzblick und Draufsicht um. Über **Gruppe** erstellst du einen Raum oder trittst mit einem Code bei. Alle Spieler einer Gruppe müssen dieselbe Server-URL aufrufen.

## Änderungen festhalten

Halte jede Projektänderung in einem Git-Commit fest. Prüfe zuerst die geänderten Dateien und beschreibe im Commit kurz, was sich geändert hat.

## Build

```sh
npm run build
```

Das erstellt den Cloudflare-Worker-Build und die Datenbankmigrationen in `dist/`. Der Worker verwendet das D1-Binding `DB`. Bei einem Sites-Build kannst du die projektspezifische Hosting-Datei lokal als `.openai/hosting.json` hinterlegen.

Three.js liegt mit seiner MIT-Lizenz in `public/`.
