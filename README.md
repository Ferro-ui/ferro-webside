# Ferro Stålentreprenør — nettside

Statisk nettside for **Ferro Stålentreprenør AS**, en totalentreprenør for stålbygg.
Ren HTML/CSS/JS uten rammeverk. Innholdet ligger i `content/` og redigeres i admin på `/admin/`.
`index.html` er malen; `node scripts/build.mjs` fyller den med innholdet og legger nettstedet i `_site/`.
GitHub Actions bygger og publiserer ved hver endring i `main`. Se [docs/admin.md](docs/admin.md).

## Innhold

| Fil | Beskrivelse |
|-----|-------------|
| `index.html` | All markup for de seks skjermene (Hjem, Skisser ditt bygg, Prosjekter, Prosjekt-detalj, Om oss, Kontakt) + nav, footer og lightbox |
| `css/styles.css` | Globale stiler, keyframes og responsive regler |
| `js/app.js` | Liten, avhengighetsfri runtime: hash-ruting, prosjektgrid + detaljvisning, prosjektsøk og lightbox |
| `css/home-2026.css` | Stiler for alle skjermene og den felles toppmenyen (2026-designet), avgrenset til `.home26` med `h26-`-klasser |
| `js/home-2026.js` | Forsidens dronefilm (bildetekster, pause/spill av) og rullelenker |
| `assets/video/hero-drone-v4-*.mp4` | Hero-video i 1080p, 720p og 480p |
| `js/inquiry.js` | Kontaktskjemaet: sender via `js/inquiry-send.js`. Med vedlagte tegninger, eller hvis sendingen feiler, lager det et e-postutkast. |
| `js/inquiry-send.js` | Bygger meldingen (emne, svaradresse, felt) og sender den. Først via Ferros egen sendetjeneste (`contact.inquiryEndpoint`, se `worker/`), ellers via FormSubmit til `contact.inquiryEmail`. Brukes av skissen (steg 3) og kontaktskjemaet. |
| `worker/` | Cloudflare Worker som sender forespørsler med vedlegg via Resend på sekunder. Se `worker/README.md`. |
| `assets/photos/`, `assets/flight/` | Fotoene. Et foto `navn.webp` kan ha mindre kopier `navn-1280.webp` og `navn-640.webp` ved siden av seg, som opplastinger fra admin. |
| `scripts/image-manifest.mjs` | Skriver `lib/asset-images.mjs` (pikselstørrelse og mindre kopier). Kjør den etter at du har lagt til eller byttet et foto; da får bildet `srcset`, `sizes`, `width` og `height`. |
| `server.js` | Enkel statisk server for lokal forhåndsvisning (ikke nødvendig i produksjon) |

## Kjøre lokalt

```bash
node server.js
# åpne http://127.0.0.1:8011
```

Eller hvilken som helst statisk filserver — siden trenger ingen backend.

## Teknisk

- **Skjermer** byttes via hash-ruting (`#hjem`, `#prosjekter`, `#prosjekt/<slug>`, `#omoss`, `#kontakt`).
- **Prosjektliste og detaljvisning** genereres fra dataene i `js/app.js`.
- Inline-stiler normaliseres ved oppstart slik at de responsive `[style*=…]`-reglene treffer.
- Prosjektbilder og portretter ligger lokalt som WebP i `assets/photos/`.

## Deploy

Publisert via GitHub Pages fra `main`-grenen.
