# Velvet Royale

Begehbares First-Person-Casino mit virtuellen Chips. Spiele gemeinsam Blackjack und Roulette, probiere die Spielautomaten aus oder besuche die Bar.

[Aktuelle Spielversion öffnen](https://velvet-royale-casino.amber-cat-8288.chatgpt.site/)

Der Sternengruft-Automat bietet zehn Freispiele mit einem expandierenden Symbol. Ein eigener Kleeblatt-Automat hat ein separates Bonusspiel. Die Mechaniken orientieren sich lose an den veröffentlichten Regeln zu [Book of Ra Deluxe](https://bestslots.uk.com/slots/book-of-ra-deluxe/) und [Clover Cash Reel Attraction](https://www.winwin.at/spielen/spielbibliothek/clover-cash-reel-attraction), sind hier aber eigenständig umgesetzt.

## Lokal starten

Du brauchst Node.js ab Version 22.13.

```sh
npm start
```

Öffne anschließend [localhost:8787](http://localhost:8787). Die Spielstände liegen in einer lokalen SQLite-Datenbank in `data/`.

Mit WASD läufst du und mit der Leertaste springst du. Mit E setzt du dich oder stehst auf. An Blackjack- und Roulette-Tischen wechselt T zwischen Sitzblick und Draufsicht. B öffnet das Emote-Menü und Z startet die Zigarettenanimation. Über **Gruppe** erstellst du einen Raum oder trittst mit einem Code bei. Alle Spieler einer Gruppe müssen dieselbe Server-URL aufrufen.

## Projekt aktuell halten

1. Prüfe jede Änderung und halte sie in einem Git-Commit fest. Das gilt auch für README und Konfiguration.
2. Pushe jeden Commit, damit der aktuelle Quellstand auf GitHub verfügbar ist.
3. Sobald das Cloudflare-Deployment eingerichtet ist, veröffentlichen GitHub Actions automatisch. Prüfe nach dem ersten Deploy den Spiellink und aktualisiere diese README, falls die Adresse wechselt.

## Build

```sh
npm run build
```

Das erstellt den Cloudflare-Worker-Build und die Datenbankmigrationen in `dist/`. Der Worker verwendet das D1-Binding `DB`. Bei einem Sites-Build kannst du die projektspezifische Hosting-Datei lokal als `.openai/hosting.json` hinterlegen.

## Kostenlos automatisch veröffentlichen

Der GitHub-Workflow `.github/workflows/deploy-cloudflare.yml` testet und baut das Spiel bei jedem Push auf `main` und veröffentlicht es als Cloudflare Worker unter einer kostenlosen `workers.dev`-Adresse. Die statischen Spieldateien werden separat ausgeliefert; Profile und Spielstände liegen in einer neuen Cloudflare-D1-Datenbank. Bestehende Daten aus einem anderen Hosting werden nicht übertragen.

Einmalige Einrichtung:

1. Erstelle in einem kostenlosen Cloudflare-Konto eine D1-Datenbank namens `velvet-royale-casino` und notiere ihre UUID.
2. Erstelle ein Cloudflare-API-Token mit der Vorlage **Edit Cloudflare Workers** und zusätzlich **D1: Edit** für dieses Konto.
3. Lege in GitHub unter **Settings → Secrets and variables → Actions** die Secrets `CLOUDFLARE_API_TOKEN` und `CLOUDFLARE_ACCOUNT_ID` sowie die Variable `CLOUDFLARE_D1_DATABASE_ID` an.
4. Starte den Workflow **Deploy to Cloudflare** einmal unter **Actions → Run workflow**. Er legt das Schema an und veröffentlicht die App; danach deployt jeder Push auf `main` automatisch.

Das Cloudflare-Free-Angebot hat Nutzungslimits; laut [Workers-Preisdokumentation](https://developers.cloudflare.com/workers/platform/pricing/) sind derzeit bis zu 100.000 Worker-Aufrufe pro Tag enthalten. Die bisherige ChatGPT-Sites-Adresse wird dadurch nicht übernommen.

Three.js liegt mit seiner MIT-Lizenz in `public/`.

## Menschenmodelle

Das gemeinsame Animationsskelett und die Ersatzmodelle stammen aus den [MakeHuman-Kernassets (CC0 1.0)](https://github.com/makehumancommunity/makehuman/blob/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/LICENSE.md). Die Casino-Kostüme und Animationen sind für Velvet Royale umgesetzt.

Die Datei `public/humans.json` ist browserfertig. Für einen Neu-Export erwartet `scripts/prepare-humans.py` lokal `base.obj`, `default.mhskel`, `default_weights.mhw` und die vier in `VARIANTS` aufgeführten MakeHuman-Formvarianten. Der Webserver braucht Python nicht.

Die Kleidungsoberflächen verwenden verkleinerte CC0-Normalen- und Rauheitskarten von Poly Haven. [Floral Jacquard](https://polyhaven.com/a/floral_jacquard) für Uniformen, [Denim Fabric 05](https://polyhaven.com/a/denim_fabric_05) für Freizeitkleidung und [Crepe Satin](https://polyhaven.com/a/crepe_satin) für Bühnenkostüme.

Körper, Hände, Gesichter und Haare stammen aus [Average Man und Average Woman von vinish.dev](https://vinish.dev/free-3d-models/base-bodies), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Velvet Royale reduziert die Geometrie, passt die Proportionen an das gemeinsame Animationsskelett an und erstellt daraus eigene, texturierte Kleidungsflächen. Der Export lässt sich mit `python3 scripts/prepare-heads.py man-average.glb woman-average.glb public/heads.json` wiederholen.

Die Porträts im Casino sind angepasste Versionen von [Southeast Asian Woman Head](https://mint.gg/free-3d-models/southeast-asian-woman-head) sowie [African Woman Head](https://mint.gg/free-3d-models/african-woman-head), [European Woman Head](https://mint.gg/free-3d-models/european-woman-head) und [Middle Eastern Man Head](https://mint.gg/free-3d-models/middle-eastern-man-head) von Mint, CC0 1.0. Der Export mit `scripts/prepare-portraits.py` kürzt die Büsten am Hals, erhält die Quellgeometrie samt UV-Nähten und exportiert die eingebetteten Texturen über `sips` mit 768 Pixeln Kantenlänge.
