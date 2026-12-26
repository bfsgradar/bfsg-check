# bfsg-check

Accessibility check for the terminal and CI. It opens pages in a real browser (Chromium) and tests them with [axe-core](https://github.com/dequelabs/axe-core) against WCAG 2.1/2.2 level A and AA. It also measures something axe-core has no rule for: **whether the page scrolls sideways at 400% zoom** ([WCAG 1.4.10 Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)).

Runs entirely on your machine, no telemetry, MIT licence. *[Deutsche Fassung](README.md)*

## Use

Requires Node.js 20 or later. Install the browser once, then run the check:

```sh
npx playwright install chromium
npx github:bfsgradar/bfsg-check --lang en https://www.example.com https://www.example.com/cart
```

```
https://www.example.com/

  [critical] Images must have alternative text (12×, WCAG 1.1.1)
    How to fix: https://dequeuniversity.com/rules/axe/4.14/image-alt
    - .product-card:nth-child(1) > img

  [moderate] Page scrolls sideways at 320 px (400% zoom): content is 620 px wide (1×, WCAG 1.4.10)
    How to fix: https://www.w3.org/WAI/WCAG22/Understanding/reflow.html
    - #content > div.banner
```

| Option | Effect |
|---|---|
| `--lang en` | English output, the default is German |
| `--json` | Result as JSON |
| `--summary <file>` | Append a Markdown report to a file |
| `--fail-on <level>` | Exit code 1 from `critical`, `serious` (default), `moderate` or `minor`; `never` turns it off |

Exit codes: `0` passed, `1` findings at or above the level, `2` wrong usage or a page could not be checked.

## GitHub Actions

```yaml
name: Accessibility
on: [push]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: bfsgradar/bfsg-check@v1
        with:
          urls: |
            https://staging.example.com
            https://staging.example.com/cart
          lang: en
          fail-on: serious
```

The findings appear as a table in the job summary.

## The reflow check

The page is resized to 320 CSS pixels, which is what a 1,280 px wide window looks like at 400% zoom. If the content is more than 20 px wider than the window, the check reports the innermost elements that stick out. Fixed elements and content inside its own scroll container are not counted. Maps, diagrams and data tables may scroll sideways under WCAG, so a person has to judge the finding. That is why its level is `moderate` and does not fail a build by default.

In December 2026 we measured the homepages of 238 German online shops: 52 (22%) scrolled sideways at this width, 32 of them by more than 20 px. [Method and results](https://dev.to/bfsgradar/22-of-238-shop-homepages-scroll-sideways-at-400-zoom-and-axe-core-doesnt-flag-it-356d)

## Limits

- It checks only the pages you name and does not follow links. Please check only sites you are responsible for.
- It tells you if no link to an accessibility statement is found. Sites covered by the European Accessibility Act need to publish that information.
- Automated tests find only some of the barriers. Test keyboard use, screen readers and clarity by hand. A run without findings does not prove legal compliance.

Built by [BFSG-Radar](https://bfsgradar.de), a German accessibility monitoring service. This tool works without it. Bug reports and ideas are welcome as issues.
