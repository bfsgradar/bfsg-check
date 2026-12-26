# bfsg-check

Barrierefreiheits-Check für Onlineshops und Websites im Terminal und in der CI. Prüft im echten Browser (Chromium) mit [axe-core](https://github.com/dequelabs/axe-core) nach WCAG 2.1/2.2 A und AA und erklärt die Funde auf Deutsch, mit einem Vorschlag zur Behebung.

Dazu misst er, ob die Seite bei 400 % Zoom quer scrollt (WCAG 1.4.10). Dafür hat axe-core keine Regel.

*[English version](README.en.md): use `--lang en` for English output.*

## Benutzen

Voraussetzung: Node.js ab Version 20. Den Browser einmalig installieren:

```sh
npx playwright install chromium
```

Dann:

```sh
npx github:bfsgradar/bfsg-check https://www.example.com
npx github:bfsgradar/bfsg-check https://www.example.com https://www.example.com/warenkorb
```

Beispiel:

```
https://www.example.com/

  [kritisch] Bilder ohne Alternativtext (12×, WCAG 1.1.1)
    Behebung: Jedem <img> ein aussagekräftiges alt-Attribut geben (z. B. Produktname + Variante). …
    - .product-card:nth-child(1) > img
```

| Option | Wirkung |
|---|---|
| `--lang en` | Ausgabe auf Englisch, Standard ist Deutsch |
| `--json` | Ergebnis als JSON |
| `--summary <datei>` | Bericht als Markdown an eine Datei anhängen |
| `--fail-on <stufe>` | Exit-Code 1 ab `critical`, `serious` (Standard), `moderate` oder `minor`; `never` schaltet das ab |

Exit-Codes: `0` bestanden, `1` Funde ab der gewählten Stufe, `2` Aufruf fehlerhaft oder Seite nicht prüfbar.

## In GitHub Actions

```yaml
name: Barrierefreiheit
on: [push]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: bfsgradar/bfsg-check@v1
        with:
          urls: |
            https://staging.example.com
            https://staging.example.com/warenkorb
          fail-on: critical
```

Die Funde stehen als Tabelle mit Behebung in der Zusammenfassung des Jobs. `fail-on` hat dieselben Stufen wie im Terminal, Standard ist `serious`. Mit `lang: en` erscheint der Bericht auf Englisch.

In anderen CI-Systemen, zum Beispiel GitLab:

```yaml
barrierefreiheit:
  image: node:22
  script:
    - npm install github:bfsgradar/bfsg-check
    - npx playwright install --with-deps chromium
    - npx bfsg-check https://staging.example.com --fail-on critical
```

## Was der Check kann und was nicht

- Er läuft vollständig auf Ihrem Rechner. Es werden keine Ergebnisse oder Nutzungsdaten gesendet, auch nicht an uns.
- Er prüft nur die angegebenen Seiten und folgt keinen Links.
- Querscrollen meldet er ab 20 px Überstand bei 320 px Breite, mit der Stufe `moderate`. Mit der Standardeinstellung bricht der Build deshalb nicht ab, mit `--fail-on moderate` schon. Karten und Datentabellen dürfen quer scrollen, am besten in einem eigenen Scrollbereich; diesen zählt der Check nicht mit.
- Er meldet zusätzlich, wenn kein Link zu einer Barrierefreiheitserklärung zu finden ist.
- Bekannte Fehlalarme filtert er heraus, etwa Text in Klammern bei WCAG 2.5.3 (in axe-core 4.14.1, [dort bereits geändert](https://github.com/dequelabs/axe-core/pull/5499)).
- Automatische Tests finden nur einen Teil der Barrieren. Tastaturbedienung, Screenreader und Verständlichkeit müssen Sie von Hand prüfen. Ein Ergebnis ohne Funde ist kein Nachweis, dass eine Seite das Barrierefreiheitsstärkungsgesetz (BFSG) erfüllt, und keine Rechtsberatung.

Bitte prüfen Sie nur eigene Seiten oder Seiten, für die Sie zuständig sind.

## Mehr dazu

- [Welche Fehler deutsche Onlineshops am häufigsten haben](https://bfsgradar.de/studie/bfsg-studie-2026) (eigene Messung, 60 große Shops, Daten unter CC BY 4.0)
- [WCAG-Kriterien auf Deutsch erklärt](https://bfsgradar.de/wcag)
- Ohne Installation: [Online-Check von BFSG-Radar](https://bfsgradar.de/barrierefreiheit-pruefen)

Entwickelt von [BFSG-Radar](https://bfsgradar.de), einem kostenpflichtigen Monitoring-Dienst mit kostenlosem Check. Dieses Werkzeug ist davon unabhängig nutzbar und steht unter der MIT-Lizenz. Fehler und Vorschläge gern als Issue.
