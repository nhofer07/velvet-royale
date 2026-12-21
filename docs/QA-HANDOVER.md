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

## Zusatzwunsch 21.12. – keine Flüssigkeitsanzeige

Commit `ae42eea82452d4b6d63779260ae532e5df0d2f86` entfernt die Flüssigkeitsanzeige aus der gesamten UI; an der Bar wird ausschließlich der Alkoholbalken angezeigt, am Buffet bleiben Sättigung und Alkohol. Durst-Toast entfernt, Hunger-Toast und interne Flüssigkeits-/Getränkelogik bleiben für bestehende Spielstände unverändert. `node --check public/app.mjs` und gezielte Prüfung der HTML-/JS-Referenzen erfolgreich. Vollständiger Build/Regression siehe folgende Etappe. Browserprüfung des neuen Stands weiterhin EPERM/DNS-blockiert.

## Etappe 3a – statistische Ausgangsmessung und exakte Roulette-Abbildung

Während die visuelle Figurenabnahme technisch blockiert war, wurde ein unabhängiger, reproduzierbarer Statistik-Audit umgesetzt. `node scripts/audit-slots.mjs 200000` läuft auf der echten Serverlogik, inklusive Freispielketten und einmaliger Einlösung ohne App-Datenbank. 2 Mio. bezahlte Runden insgesamt; je Automat 200.000. Die Zahlen dieses Laufs sind in `docs/slot-audit-baseline.json` festgehalten. Der Zufallsstrom ist kryptografisch, ein Wiederholungslauf wird ähnliche, nicht identische Stichprobenwerte liefern.

| Spiel | Auszahlung > 0 (bezahlt) | Netto + (bezahlt) | Bonusstart | RTP inkl. Freispiele | Std.-Abw. in Einsätzen |
|---|---:|---:|---:|---:|---:|
| classic | 44.25% | 44.25% | 0.00% | 125.16% | 2.76 |
| vault | 10.88% | 10.88% | 8.09% | 66.05% | 2.75 |
| reef | 4.38% | 4.38% | 0.00% | 10.32% | 0.51 |
| polar | 15.31% | 15.31% | 0.00% | 91.20% | 3.38 |
| orchard | 9.58% | 9.58% | 0.00% | 44.14% | 2.06 |
| midnight | 21.64% | 21.64% | 0.00% | 83.89% | 2.16 |
| citadel | 71.72% | 57.70% | 0.00% | 558.53% | 8.77 |
| neon | 23.69% | 23.69% | 0.00% | 113.10% | 3.32 |
| solar | 17.93% | 17.93% | 0.00% | 56.86% | 1.56 |
| forge | 4.39% | 4.39% | 0.00% | 25.61% | 1.35 |

Befund: Jadezitadelle 558,53% und klassischer Automat 125,16% RTP, Nebelriff dagegen nur 10,32%. Das sind erhebliche Balancing-Folgen, keine kleinen Messabweichungen. Der klassische Automat hat rechnerisch genau 125% RTP; noch keine Auszahlungsregeln geändert. Der Vault-Bonus startet ca. 8,09% der bezahlten Runden (inklusive Retrigger 46.205 Freispiele). Auszahlungen gleich Einsatz werden nicht zu Nettogewinnen gezählt. Der auditierte Zyklus zieht den ursprünglichen Einsatz einmal ab und rechnet alle Freispiele hinzu; Standardabweichung und 95%-Intervall beziehen sich auf diese unabhängigen Zyklen. Trefferquoten beziehen sich getrennt auf den bezahlten Dreh, nicht auf den gesamten Zyklus.

Vergleichswerte (nur Design-Referenz, keine realen Einsätze): NetEnt Starburst r4 mit 95,05% theoretischem RTP und 22,4% Gesamt-Trefferquote; PG Soft Eureka Legends 96,77% theoretisches RTP, Bonus-Hit-Rate 0,53%. Spadegaming Caishen beschreibt 96,81% RTP, mittlere Volatilität und ein Bonus-Spiel ungefähr alle 275 Runden. Das sind unterschiedliche Mechaniken, nicht identische Definitionen von Nettogewinn, daher keine fremden Designs kopieren. UK Gambling Commission erläutert statistisches RTP und Volatilität; Zielwerte für Velvet Royale vorläufig 94–97% RTP je getrenntem Spiel, etwa 15–25% Treffer bei normalem Linien-Spiel (bei Cluster/High-Volatility bewusst anders), Freispiele bei Bonusslot z. B. 0,5–1,0% bezahlte Auslöser. Nettogewinnquote separat messen statt mit Trefferquote gleichzusetzen. Zielwerte sind eigene Designentscheidung für ein Unterhaltungsspiel, nicht gesetzliche Anforderungen. Für den nächsten Balancing-Commit Strip/Paytable und UI-Regeln konsistent gestalten, mathematische Enumeration und große Simulation vergleichen; bei Freispiele zusätzlich Rekursion und Cap im Modell beachten. Kein dynamisches Ausgleichen nach Spieler-Verlusten.

Quellen:
- https://www.gamblingcommission.gov.uk/public-and-players/guide/return-to-player-how-much-gaming-machines-payout
- https://www.gamblingcommission.gov.uk/authorities/codes-of-practice/guide/page/how-to-calculate-return-to-player-rtp
- https://cdn-sp.kertn.net/assets/cms/App_Data/20e8c524-e223-48de-9382-7401c87cd065/PDFs/GameRules/Netent/GamerulesEN/StarburstTM_starburst_not_mobile_Game_Sheet_mrtp_default_en.pdf#page=10
- https://www.pgsoft.com/uploads/Games/Pdf/Eureka_Legends_Gameinformation_EN.pdf#page=4
- https://clientzone.betconstruct.com/media/download/y7prpp/Caishen_Product_Sheet_EN.pdf

Roulette: Die bisherige HMAC-Auswertung `uint32 % 37` bevorzugt einige Fächer rechnerisch minimal. Neue Ablehnung des unvollständigen Restintervalls, nächste 32-Bit-Wörter desselben Digests, ansonsten domain-separierter HMAC-Fallback; identischer Spielausgang bei zuvor gültigem ersten Wort. Tests prüfen jedes Fach an beiden Intervallenden, verworfene Wörter und 37.000 deterministisch ausgewertete HMAC-Runden (Chi² 32,66, Erwartung 1000 je Fach). Alle vorhandenen europäischen Wettfelder liefern bei Summe über 37 Fächer 36 Einsätze zurück. Blackjack: 4.000 vollständige zufällige 52er-Schuhe, keine doppelten Karten, alle Karten möglich; natürliche Blackjack-Auszahlung, Push, Split-21 und Bust-Cases geprüft; bestehende gemeinsame Runden-/Split-/Double-Tests weiterhin aktiv. Zusätzliche Reconnect- und parallele Idempotenztests sowie Browserabläufe offen. Neue Tests in `npm test` integriert.

## Etappe 1b – hochauflösende, intakte Porträts (Fortsetzung 21.12.)

Der Download neuer Faceunits-Assets war im Browser wegen DNS nicht möglich. Stattdessen die vorhandenen, in README dokumentierten CC0-Mint-GLBs erneut verarbeitet. Der alte Export verschmolz räumlich nahe Vertices sogar über UV-/Normalengrenzen. Der neue Export bewahrt Quelltriangulierung und UV-Inseln, entfernt nur nach Quantisierung flächenlose Dreiecke und erhöht die Texturauflösung von 384 auf 768 Pixel. Dreiecke je Porträt vorher → nachher: Asian 12.725→17.221, Short 11.394→16.058, European 11.277→15.995, Man 11.289→15.523. Die JSON-Datei wächst von 1,1 auf 1,9 MB vor Brotli-Kompression.

Sichtung: unabhängige orthografische CPU-Texturprojektion frontal (keine echte Casinoszene) in `work/face-review`. Alte Juna/Short-Projektion zeigte zahlreiche sichtbare dreieckige Löcher/Flecken an Haar, Nase, Hals; beim neuen Export sind sie geschlossen und die Haut-/Haardetails klarer. Alle vier neuen Frontalansichten überprüft. Beim Mann bleiben feine Linien in der Quelltextur sichtbar; Haar/Ohren/Lippen waren deutlich erkennbar. Kein echter Beleuchtungs-/Animations-Browsernachweis. Ausführbare Tests: alle Porträts >15.000 Dreiecke, gültige Indizes, keine degenerierten Flächen; `npm test` und Build vollständig PASS. Weitere Schritte: echte Gesichtsmorphs, Handkontakt und vollständige Spielansicht. Der Benutzer übernimmt Git-Push; keine Veröffentlichung in dieser Sitzung behaupten.

## Etappe 1c – Blinzeln und dezente Gesichtsmimik

Auf den intakten Quellscans zuerst Juna/Short als Pilot: obere/untere Lidpartie per lokalen Landmarken in Richtung Lidspalt deformiert, Mundwinkel separat angehoben. Frontalprojektionen in Neutral, Blinzeln, Lächeln betrachtet; deutlich sichtbarer Lidschluss bzw. angehobene Mundwinkel. Danach die Landmarken auf die übrigen drei Quellporträts kalibriert und deren Frontalprojektionen einzeln betrachtet. Dünner heller Restspalt beim vollen Blinzeln ist bei einem Scan mit eingebrannten Augen möglich; kein unabhängiges Augapfel-Rig, kein vollständiger ARKit-Satz, kein Sprechen/Jaw-Open. Keine Behauptung, dass das damit GTA-Qualität erreicht.

Die Laufzeit verwendet echte relative Positions- und Normalen-Morphs `blink` und `smile` auf der Kopfgeometrie (nicht Iris-Skalierung). Normalen werden per Tangenten-Finite-Differenzen transportiert, UV-Nähte bleiben intakt; individuell versetzte unregelmäßige Blinzelzyklen, dezente Lächelvariation; Reduced Motion respektiert. Alle Rollen mit diesen vier Porträts nutzen die Morphs. Test: Lidöffnung <8% des Ausgangswerts bei voller Deformation, positiver Mundwinkelversatz, keine unendlichen/entarteten Gesichts-Morph-Offsets, tatsächliche Three-Skinning-Vertexverschiebung und Reset aller Varianten, Timingkontinuität. `npm test` PASS, Build PASS. Laufzeit-/Casinosichtprüfung aus Nähe/Bewegung weiterhin ausstehend; der eigene CPU-Render war nur Source-Mesh-Texturprojektion.

## Etappe 2a – Handflächenkontakt und stabile Schritte

- Klatschen: vor der Änderung ca. 36 mm nächster Mesh-Vertex-Abstand der Handflächen in Ego-Perspektive bei 540 ms; dritte Person männlich ca. 10,4 mm horizontale Überlappung. Neue IK-Ziele näher am Körper, leicht reduzierte Höhenversetzung, individuell kalibrierte Zielbreite. Messmethode: tatsächlich verformte Hautvertices mit >55% Handgelenksgewicht in 55-mm-Umkreis um anatomischen Handflächenmittelpunkt, nicht reine IK-Ziele. Peak max. nächster Vertex-Abstand 4,6 mm bei Ego/männlich/weiblich über vier Klatschbeats, horizontale Überlappung <3 mm; >12 cm Abstand in den offenen Phasen. Sichtprüfung realer Handflächen weiterhin notwendig.
- Lokomotion: reduzierte Schrittlänge und automatische kleine Beckenabsenkung (bis 75 mm zusätzlich), wenn ein gepflanzter Knöchel sonst außerhalb der Beinreichweite liegt. Ziel und Weltkontakt bleiben unverändert, losgelöste Schritte können sich erholen. Ursprünglicher Geh-/Dreh-/Sprung-/Sitztest: 219 gepflanzte Messframes, max. Abstand gerundet 0,000 m gegenüber 0,070 m zuvor. Separate zwei Körpervarianten bei 1,6 und 3,4 m/s, 316/231 gepflanzte Frames pro Modell, 9/8 Erholungsfreigaben beim Richtungswechsel, max. Knöchelfehler gerundet 0,0000 m. Messung gilt für Gelenkposition, nicht automatisch für komplette Schuhsohle/Materialkollision; Browser-Abnahme bleibt offen.
- 4.500 Tanzframes und Griffknochen-Tests weiterhin PASS; neue vollständige visuelle Pol-Kontaktanalyse und Stoff-/Schulterblattprüfung noch nicht erledigt. Die aktualisierten Tests und der vollständige Build werden nach dieser Etappe ausgeführt.

## Etappe 3b – ausgewogene Slots: exakte Enumeration + 2,5 Mio. bezahlte Drehungen

Statische, für alle Spieler identische Reel-Strips und Paytables; keine adaptiven Auszahlungen, kein Echtgeld. Angepasst: Classic zahlt zwei gleiche nur nebeneinander, drei Siebener 25×, drei andere gleiche 12×. Vault startet 5 Freispiele ab drei mittleren Scatter-Symbolen (vorher zwei), Free-Spin-Retrigger und Cap bleiben unverändert. Cluster-Strips von Reef/Forge und Jadezitadelle-Ways-Strip korrigiert, übrige Gewinnfaktoren angepasst. Die Gewinntabellen sind entsprechend aktualisiert. Zehntel-Faktoren werden mit den gültigen Einsätzen exakt in halben Chips abgerechnet; frühere bereits gespeicherte Ergebnisse/ausstehende Auszahlungen und Bonusansprüche bleiben unverändert. Nach Wiederverbindung wird das tatsächlich gespeicherte Grid angezeigt, nicht der neue Strip für einen alten Stop.

`node scripts/exact-slots.mjs` enumeriert jede gleichwahrscheinliche Reel-Stop-Kombination. Vault-Chain berücksichtigt die Wahrscheinlichkeit weiterer Freispiele und den bestehenden Cap über eine endliche Markov-Rekursion. `node scripts/audit-slots.mjs 250000` verwendet die tatsächliche Server-Engine inklusive einmaliger Einlösung. 250.000 bezahlte Drehungen pro Spiel, zusammen 2.500.000; Freispiele zusätzlich. Standardabweichung des vollständigen Zyklus pro bezahltem Einsatz (siehe Rohdaten für 95%-Intervalle).

| Spiel | Exakter RTP | Simulation | Treffer bezahlt | Netto + bezahlt | Bonusstart | SD |
|---|---:|---:|---:|---:|---:|---:|
| classic | 94.91% | 95.43% | 30.65% | 30.65% | 0.00% | 2.55 |
| vault | 96.68% | 96.99% | 10.76% | 10.76% | 0.85% | 4.32 |
| reef | 95.29% | 96.15% | 26.05% | 26.05% | 0.00% | 2.30 |
| polar | 95.69% | 97.33% | 15.55% | 15.55% | 0.00% | 3.47 |
| orchard | 94.82% | 95.39% | 14.45% | 14.45% | 0.00% | 3.67 |
| midnight | 95.43% | 95.79% | 21.66% | 21.66% | 0.00% | 2.46 |
| citadel | 94.42% | 93.97% | 18.59% | 14.68% | 0.00% | 4.27 |
| neon | 95.09% | 95.73% | 23.91% | 23.91% | 0.00% | 2.76 |
| solar | 95.37% | 94.91% | 17.97% | 17.97% | 0.00% | 2.59 |
| forge | 95.96% | 95.26% | 8.38% | 8.38% | 0.00% | 3.55 |

Alle exakten RTP-Werte liegen im festgelegten 94–97%-Korridor, Varianz und Trefferquoten unterscheiden sich bewusst nach Spieltyp. Polar-Stichprobe liegt knapp außerhalb des asymptotischen 95%-Konfidenzintervalls (2,37 Standardfehler, bei zehn unabhängigen Vergleichen erwartbare Abweichung), alle Abweichungen <4 SE. Rein rechnerisch exakter Wert Polar 95,688%. Sternengruft exakter Bonusstart 0,856%; Jadezitadelle bezahlt ca. 18,625% der Drehungen aus, aber ein Teil davon nur Einsatz zurück, darum geringere Nettogewinnquote. Keine Echtgelderträge versprochen, alle Werte virtuelle Chips; eine einzelne Sitzung kann stark abweichen. Statistische Auswertung ist nicht regulatorische Zertifizierung. Die ursprünglichen Vergleichsquellen sind in Etappe 3a dokumentiert.

QA: `tests/slots.mjs` kontrolliert Classic-Enumeration, Scatter-Regel, Grid/Payout-Rundung, Freispiele mit ursprünglichem Einsatz, idempotente Verbuchung, Darstellung historischer Grid-Daten und protokollierte Simulation vs. exakte Werte; in `npm test` integriert. Vollständige Browser-Abnahme mit neuer Paytable bleibt offen.

## Etappe 3c – Sitzplatz-Reconnect, Setzschluss und einmalige Auszahlung

Automatisierter Integrationstest der echten Request-Handler mit zwei Profilen und einem SQLite-In-Memory-Adapter (keine echten Browser/WebSocket-Sitzungen). Sitzplatz-Ablauf durch Zurückdatieren simuliert; Wiederaufnahme mit Session-Cookie und Neu-Claim, laufende Einsätze bleiben erhalten. Roulette: verspäteten Einsatz nach Setzschluss abgewiesen, gleichzeitige Abrufe, gemeinsame Zahl und exakte Netto-/Chip-Abrechnung für beide Profile, sechs weitere parallele Abrufe pro Profil ohne Buchungswiederholung. Blackjack: während aktiver Runde abgelaufenen Sitz neu geclaimt, weiterer Einsatz abgelehnt, beide Spieler mit deterministischem Schuh abgewickelt; sechs parallele Settlement-Requests beim Split/Double-Szenario sowie doppelt gesendeter Double-Befehl mit derselben Versionsnummer (nur einmal akzeptiert). Konto-Upgrade, Logout und erneuter Login mit unverändertem Profil, Stand und letztem Ergebnis getestet. Keine allgemeine Garantie für Wiederholung identischer additiver Wettrequests ohne Request-ID; diese Netzwerk-Retry-Situation und tatsächliche Multi-Browser-Reconnect-Abnahme bleiben offen.

Abschluss: `npm test` PASS (alle vier Suites), `npm run build` PASS, `git diff --check` PASS. Lokaler Branch main in dieser Arbeitskopie; kein Push und keine Veröffentlichung durch den Assistenten (Benutzer übernimmt Push). Öffentlicher Link zeigt bis zum Deployment den älteren Stand.

### Commit-Kette seit GitHub-Ausgangsstand e0f89b3

- 70dc42b – Hals-/Kragen-Normalen, Hauttöne, Erstübergabe
- 70d1678 – QA-Stand und Hosting-Vergleich
- ae42eea – Flüssigkeitsanzeige entfernt, Alkoholanzeige beibehalten
- 8c89b49 – mathematischer Baseline-Audit, Roulette-Rejection-Sampling
- 8fb6ec4 – intakte Porträt-Geometrie und 768px-Textur
- 8c65ba8 – Mimik-Morphs und automatisierte Tests
- 9cb48f6 – Klatschkontakt und Fuß-IK
- b333659 – Slot-Mathematik, Simulation und Gewinntabellen
- Nachfolgender Commit – erweiterte Mehrspieler- und Reconnect-Tests, diese Übergabe.

### Nächste Sitzung

1. Neueste Commit-Kette in dieser Arbeitskopie übernehmen, zuerst `npm test` und `npm run build`.
2. Lokalen Build im Browser öffnen und vier Porträts (alle Rollen) in tatsächlicher Casinobeleuchtung kontrollieren, Vorder-/Seiten-/Rückansichten in Bewegung; vollständig geriggte CC0-/lizenzierte Alternative suchen, falls Gesichter oder Kleidung visuell nicht genügen. Eigenständige Augen und Blicksteuerung, reichhaltigere Ausdrucksformen und vollwertige Kleidung/Animation weiter offen.
3. Tatsächlichen Griff an der Stange, Ärmel/Stoff, Dealeranimationen, alle Ego-Emotes, Fußsohlen, Gelenke aus allen Richtungen visuell abnehmen; Slot/Roulette/Blackjack/Bar/Buffet/Revue/Gruppe/Profile/Fullscreen/Ton/Laptop-FPS und Netzwerk-Retry mit zwei Browserprofilen durchspielen.
4. Push durch Benutzer, bestehende Site aus Hosting-Konfiguration aktualisieren und live erneut gegen den Commit prüfen. Keine Live-Abnahme der neuen Version in dieser Sitzung möglich (lokaler Server konnte im Sandbox-Kontext keinen Port binden, DNS für Git-/Asset-Zugriff blockiert).

## Etappe 1d – Blickbewegung und Augenbrauen

Der Benutzer hat den lokalen Node-Server außerhalb der Sandbox gestartet. Die Seite `http://127.0.0.1:8787/` lädt im In-App-Browser erfolgreich. Bühne in Bewegung mit allen drei Figuren gesehen, keine Browser-Fehler im Log. Gesichter laut Benutzer bereits zufriedenstellend; Körperproportionen, Kleidungsform und Bewegungen haben Vorrang.

Originale CC0-Porträt-Texturen: eigenes Skript projiziert die Augenpartien in eine kleine Atlastextur; Shader verschiebt die Originalfarbwerte innerhalb der Augenöffnung mit voneinander getrennten Blickvektoren, vergenter Nahfokus oder diskrete spontane Blicksprünge. Bei Blink wird die Blickverschiebung deaktiviert. Zusätzlicher Augenbrauen-Morph für alle vier Gesichter. Kein vollständiger separater Augapfel-Rig; begrenzte Blickwinkel. Prüftest für Blickkontinuität, Nahkonvergenz, Reduced Motion, Morphs und uniforms.
Drei unterschiedliche lokale Körperform-Parameter verändern Brustkorb und Hüfte/Becken der Bühnenfiguren mit gleicher glatter Abbildung von Haut- und Kleidungsvertices. Die bestehende blickdichte zweiteilige Bühnenkleidung bleibt bedeckend. Browser: Kurven sichtbar, aber Shorts noch klobig und Oberflächen teils zu stark glänzend; Gelenke und sichtbare Hals-/Kleidungsnähte weiter zu verbessern.
`npm test` PASS, `npm run build` PASS.

## Etappe 2b – Körpermesh, Bühnenkostüm und sichtbare Figuren (21.12.)

Die Körperexporte erhalten nun die intakte Vinish-Quelltopologie statt der früheren räumlichen Vertex-Verschmelzung: männlich 42.612 Vertices / 80.123 Dreiecke, weiblich 46.580 Vertices / 86.599 Dreiecke. Flächenlose Dreiecke nach Quantisierung entfernt; UV-Inseln erhalten, Normalen an deckungsgleichen Nähten innerhalb derselben Oberfläche geglättet. Haut und Kleidung werden gemeinsam geformt; weichere Becken-/Oberschenkel-Gewichte und unterschiedliche kurvige Proportionen. Die bestehenden blickdichten zweiteiligen Bühnenkostüme haben feine Stoffstruktur und eingefasste Ränder, nicht durchsichtige oder neu zugeschnittene Tangas. Keine Lizenzänderung gegenüber den dokumentierten CC BY 4.0-Quellmodellen. Vollständig realistische Gelenkverformung und individuell geschnittene Kleidung bleiben offen.

Browserbeobachtung: Livs Körper verschwand in einer realen Bühnenansicht, nur der Kopf blieb sichtbar. Die CPU-Skinning-Ausweichlösung wurde auf alle drei Tänzerinnen erweitert, die Matrixmultiplikation optimiert. Danach alle drei sichtbar in mehreren Vorder-/Seiten-/Rückansichten in Bewegung; keine Konsolenfehler beobachtet. Automatisierter Vergleich CPU-/GPU-Skin an Stichproben mit Toleranz <0,1 mm, 4.500 Tanzframes und bisherige Kontaktprüfungen PASS. Kein Nachweis für lückenlose visuelle Kollisionsfreiheit oder AAA-Qualität. Hemdkanten des Personals werden nun kontinuierlich im Shader statt pro Dreieck maskiert; abschließende Nahaufnahme dieses letzten Fixes noch offen.

## Etappe 4a – lokaler Browser und Laptop

Benutzer startete den Server mit `npm start`; die Seite unter `http://127.0.0.1:8787/?qa=1` wurde im Browser tatsächlich gespielt. Das optionale QA-Overlay misst 5-Sekunden-FPS und P95-Framezeiten, Drawcalls und Renderauflösung.

- Slots: 1.000 → 975 beim Einsatz 25 → 1.025 nach Auszahlung 50; Walzen, Ergebnis und Guthaben sichtbar.
- Roulette: 25 auf Rot gelegt, animierte Kugel, Setzschluss, sichtbarer Chip im Tischblick; Zahl 6, Verlust 25 korrekt, Guthaben 1.000.
- Blackjack: 25 gesetzt, Kartenwerte 16 gegen 5, Halten, Dealer 20, Verlust 25 korrekt. Fehler entdeckt: neu erstelltes Gastprofil erhielt ohne Raumwechsel keine 3D-Identität, daher eigene Karten erst nach Settlement sichtbar. `sync()` aktualisiert jetzt die Weltidentität bei jeder Profil-ID-Änderung. Erneute Runde mit frischem Gast noch visuell zu bestätigen.
- Bar: Bier 15 abgebucht (975 → 960), Alkoholanzeige 33, keine Flüssigkeitsanzeige. Buffet: Salat 30 abgebucht (960 → 930), Sättigung 46 → 70. Vollbild ein/aus und Guthaben korrekt sichtbar. Reload zeigte weiterhin 930. Profil-Speichermaske gesehen; Konto-Upgrade/Login durch vorherige API-Tests belegt, nicht im Browser abgeschlossen.
- Gruppe erstellt und verlassen; isoliertes Safari-Gastprofil mit 1.000 Chips geöffnet. Zweiter Browser konnte nicht vollständig bedient werden, Automationsverbindung brach ab. Zweispieler-API-Tests weiterhin PASS; echte zweite Browser-Runde, Tonprüfung und vollständige Emote-Abnahme noch offen.
- Laptop: eine lokale Spielinstanz an den Stationen/Bühne ~59–60 FPS bei 1450×971 bzw. Tischauflösung, P95 ca. 26–34 ms; mit zusätzlicher offener Safari-Instanz ca. 20 FPS In-App und 9 FPS Safari bei 2343×1018. Mehrinstanz-Performance nicht ausreichend, Ursache nicht abschließend profiliert.

Abschluss nach Wiederverbindung: letzte Testprotokolle der vollständigen Suite und des Builds überprüft, alles PASS; `git diff --check` PASS. Stand lokal gespeichert, Push bleibt beim Benutzer. Kein neuer öffentlicher Site-Deploy in dieser Sitzung. Neueste Commit-Kette: 5ee1f64 (Blick/Mimik/Körperform), nachfolgender Commit (Körperexport, Kleidungs-Rig, CPU-Skinning, Blackjack-Gastidentität, QA-Telemetrie und diese Übergabe).
