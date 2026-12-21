# Velvet Royale – QA / Übergabe

Stand: 21.12.2026 (Europe/Vienna). Zielreihenfolge: Figuren → Animation/Kontakt → Spielmathematik und Mehrspieler → Browser-QA/Deployment. Nur virtuelle Chips.

## Etappe 0 – Ausgangsstand geprüft

- GitHub `nhofer07/velvet-royale`, `main`: Browser zeigte am 21.12.2026 `e0f89b3962136eb6270399710fe0919d553a47d0` (Replace casino portraits and blend their neck surfaces). 28 Commits.
- Lokaler Ordner `~/velvet-royale` war veraltet (`427344b`, 18.12.). Nicht zurückschreiben. Exakt passender GitHub-Export: `/Users/nicohofer/Documents/Codex/2026-12-17/erst/work/github-export/velvet-royale`. Davon wurde eine eigene Git-Arbeitskopie (mit unveränderter Historie) im beschreibbaren Workspace erstellt.
- Die gehostete Site `appgprj_6b23b75ee7108191822a118fb190b859` ist öffentlich und aktiv, Version 35 bei Abfrage; URL unverändert: https://velvet-royale-casino.amber-cat-8288.chatgpt.site/. Letzter vorhandener Sites-Checkout `450ca95` (21.12., 11:43). Sites- und GitHub-Commit-IDs unterscheiden sich. Nachträglicher rekursiver Dateivergleich: `public/`, `src/`, `tests/`, `drizzle/` und `package.json` identisch. Nur `scripts/build.mjs` unterscheidet sich (GitHub erlaubt fehlendes lokales Hosting-Manifest, Sites kopiert es zwingend).
- Öffentliche Browser-Sichtung: Startansicht lädt, Casino gerendert, Navigation zur Blackjack-Station, Sitzen/Aufstehen, Tisch-HUD mit Chip 25, sichtbare Chip-Schaltflächen; Bar-Sitzansicht mit Barkeeper und Getränkemenü; Revue-Navigation und alle drei Figuren in mehreren Tanzphasen frontal, seitlich und von hinten sichtbar. Kein Einsatz, keine Buchung, kein Kauf. Bestehende Sitzung blieb bei 80 Chips. Keine vollständige Prüfung der übrigen Funktionen.
- Sichtbare Defizite: Gesicht und Körper von Juna wirken unterschiedlich gefärbt; Mila und Juna haben sehr ähnliche Körperhautfarbe, obwohl ihre Porträts deutlich verschieden sind. Livs Hals hat einen auffälligen streifenartigen Übergang. Figuren wirken weiterhin stilisiert, mit steifer Mimik, blockig wirkenden Handstellungen und sehr glänzenden Kostümen. Der Dealer und Barkeeper haben ein nahezu identisches Gesicht. Nicht alle Kontakt- oder Gelenkfehler konnten aus den Einzelansichten geprüft werden.
- Technisch: Die vier vorliegenden Mint-Porträts haben kein Skinning, keine Animationsclips, keine Morph-Targets. `attachPortrait()` bindet sie an Kopf/Hals, gibt aber `eyes:[]` zurück; das bisherige Blinzeln in `actors.expression()` erreicht sie daher überhaupt nicht. Die vorhandenen Vinish-Mann/Frau-GLBs besitzen Skinning, aber ebenfalls keine Morph-Targets. Keine hinreichende Grundlage für glaubwürdige vollständige Gesichtsmimik ohne neue Gesichtstopologie/Transfer.
- `npm test` + `npm run build` auf unverändertem GitHub-Stand erfolgreich. Node 24.13.0.

## Etappe 1a – Halsnormalen und identitätsgebundene Hautfarben (lokaler Commit)

Commit: `70dc42be911f2bd22a9dac259dd4f88c5b91859d` — `Correct portrait collar normals and cast complexion; record QA handover`. Git-Push nach Commit mit DNS-Fehler fehlgeschlagen.

- `public/humans.mjs`: Die Normalen der CC0-Porträts werden mit der invers-transponierten Jacobi-Matrix der höhenabhängigen Halsverformung transformiert. Die vorherige unveränderte Quellnormale entsprach nicht mehr der getaperten Geometrie, insbesondere im Übergang. Positionen und Skinning bleiben gleich. Die drei Tänzerinnen erhalten eine feste, an das jeweilige Porträt angenäherte Körperpalette statt einer vom Outfit-Farbwert abhängigen Hautfarbe. Farbwahl ist vorläufig und muss bei tatsächlichem Casinolicht visuell kalibriert werden.
- `tests/rig.mjs`: numerische Tangenten-Gegenprobe an 27 Punkten einschließlich der Übergangsgrenzen; Prüfung der Einheitlänge und der Skinning-Gewichte für alle Modellvarianten; deterministische Hautfarbe auch bei geändertem Outfit. Bestehende Tests weiter aktiv.
- Ergebnis: `npm test` und `npm run build` erfolgreich. 1500 Frames je Tänzerin; Mila 1104 vollständig greifende Hände, 158 beidseitige Griffframes; Juna 1067/157; Liv 1032/117. 212 gepflanzte Gehframes, max. gemessener Abstand 0,070 m. Das ist eine mathematische Kontrolle, kein Nachweis sichtbarer Handkontakte, glaubwürdiger Gewichtsverlagerungen oder Stofffreiheit. Bestehende Regressionstests für Blackjack, Roulette und Slots bestanden; keine neue große statistische Simulation.
- Browserprüfung *der Änderung* blockiert: `npm start` mit separater QA-Datenbank und Port 8799 scheiterte mit `listen EPERM`. Öffentlicher Browser zeigt weiterhin die zuvor veröffentlichte Version. Änderungen sind daher noch nicht visuell freigegeben oder live. Kein vollständiger Austausch von Figuren oder Gesichtern; kein vorgetäuschtes Blinzeln auf statischer Büste.

## Nächste Etappe 1b – eine vollständige Pilotfigur mit animierbarer Mimik

Zuerst lokalen Server starten dürfen und in echter Casinobeleuchtung A/B betrachten. Besonders Juna ist wegen Kopf-/Halsmaterialunterschied und CPU-Skinning geeignete Pilotfigur. Neue Augen/Pupillen und Lider, kontrollierbare Mundwinkel, Kiefer und Brauen, möglichst auch Haaransatz und getrennte Kleidung. Nicht die drei Rollen auf einmal austauschen. Gesichtsbewegungen nicht durch Skalieren der Iris imitieren. Testaufrufe und Screenshot-Beobachtungen im QA-Protokoll getrennt von automatischen Tests festhalten.

Kandidat: **MPFB 2.0.16 / MakeHuman**. Kernassets inklusive Mesh, Texturen, Rig, Posen und Expressions sind CC0 1.0; Programmcode GPL/AGPL, nicht als Bibliothek ins Spiel übernehmen. Dokumentiert sind ARKit-kompatible Shape Keys über `faceunits01`, zusätzlich können Viseme im Export enthalten sein. Vor Import Lizenz des konkreten Asset-Packs und jeder Frisur/Kleidung dokumentieren, außerdem Finger-Gelenke und Export der Blendshapes aus Blender als GLB prüfen. Kein Download und keine fertige Figur in dieser Sitzung. Quellen:
- https://static.makehumancommunity.org/about/license.html
- https://github.com/makehumancommunity/mpfb2/blob/master/LICENSE.md
- https://static.makehumancommunity.org/mpfb/releases/release_2016.html
- https://static.makehumancommunity.org/mpfb/docs/exporting/export_copy.html
- https://static.makehumancommunity.org/mpfb/docs/characters/rig.html

Abnahmekriterien: eine bekleidete erwachsene Figur in Originalbeleuchtung, Gesamtfigur und Nahaufnahme an Front/Seite/Rückseite, mindestens Blinzeln, Blickwechsel, Mundwinkel, Kopf-/Halsdrehung, Arm-/Fingerpose, Gehen und Sitzen in Bewegung. Keine Geometrie-Lücken, kein sichtbarer Farbsaum oder steife Augen; Performance auf Laptop messen. Dann weitere Figuren nach gleichen Kriterien.

## Noch offen (Etappen 2–4)

- Kontakt: vorhandene Griff-Tests nicht mit Video-/Sichtbeweisen verwechseln. Fußsohle im Weltkoordinatensystem, Gelenkwinkel, Gewichtsverlagerung, tatsächliche Kontaktpunkte von Haut/Handfläche, Kostüm-Collision und Animationstransitionen überprüfen. Dealer + alle Ego-Emotes aus mehreren Perspektiven.
- Slots: öffentlich dokumentierte Vergleichswerte für RTP, Treffer, Nettogewinn, Freispiele getrennt zusammentragen, reale Vergleichsautomaten nicht kopieren. Große Simulation der tatsächlichen Spiel-Engine mit Konfidenzintervallen, Auszahlungsvarianz und Definitionen. Roulette Gleichverteilung aller 37 Felder prüfen. Blackjack Schuh, Ziehen ohne Ersatz, Split/Double/Auszahlungen; Zwei-Spieler- und Reconnect-Idempotenzregressionen gezielt erweitern. Noch keine neuen Spielregeln geändert.
- Vollständige Browserdurchläufe inklusive Slots/Roulette/Blackjack, Bar/Buffet/Revue, Gruppen, Speichern/Laden, Vollbild, Tischsicht, Chips, Ton und Performance fehlen.
- Netzwerk: lokale Git-Abfrage zu `github.com` und Site-Source-Workflow zu `git.chatgpt-team.site` scheiterten an DNS. In einer Umgebung mit Netzwerkzugriff zuerst `git fetch origin main` und auf den aktuellen Remote-Stand abgleichen (kein Force-Push). Nur geprüften Commit pushen. Vor Veröffentlichung aktuelle Site-Quelle mit kurzlebiger Sites-Berechtigung abrufen; Projekt-ID aus `.openai/hosting.json` beibehalten, öffentliche Zielgruppe unverändert. Build, save/deploy, Status prüfen und vorhandene URL erneut im Browser sichten. Nicht den älteren Checkout deployen.
