# Ferro Stålentreprenør – nettside

Nettstedet til Ferro Stålentreprenør AS, en totalentreprenør for stålbygg til næring og landbruk.
Siden er ren HTML, CSS og JavaScript uten rammeverk og uten avhengigheter. Du trenger bare Node 22 eller nyere.

Publisert side: https://ferro-ui.github.io/ferro-webside/

## Slik henger det sammen

- Innholdet ligger i `content/`. `content/site.json` har innstillinger, meny, forside, Om oss og Kontakt. Hvert prosjekt har sin egen fil i `content/projects/`.
- `index.html` er malen. `node scripts/build.mjs` fyller malen med innholdet og skriver én HTML-fil per side i `_site/`.
- Byggingen lager også `sitemap.xml` med datoen for siste endring i innholdet, `llms.txt`, `404.html` og strukturerte data (JSON-LD) om firmaet og prosjektene. Alt kommer fra `content/`.
- GitHub Actions kjører testene, bygger og publiserer til GitHub Pages ved hver endring i `main` (`.github/workflows/pages.yml`).
- I admin på `/admin/` endrer du tekster, bilder og prosjekter. Endringene lagres rett i `content/` på GitHub. Se [docs/admin.md](docs/admin.md).

## Kjøre lokalt

```bash
npm run build
npm run serve
```

Åpne http://127.0.0.1:8030/ferro-webside/. Serveren viser `_site/` på samme adresse som GitHub Pages. Bygg på nytt etter hver endring.

## Tester

```bash
npm test
cd worker && node --test
```

## Sider

Hver side har sin egen adresse og sin egen HTML-fil. Adressene starter med stien i `settings.siteUrl` (nå `/ferro-webside/`):

| Adresse | Side |
|---------|------|
| `/` | Forsiden. «Hva vi bygger» og «Slik jobber vi» er `#bygg` og `#prosess` på forsiden. |
| `/prosjekter/` | Alle prosjekter, med søk. |
| `/prosjekter/kategori/<kategori>/` | Prosjektene i én kategori. |
| `/prosjekter/<adresse>/` | Ett prosjekt. Adressen `kategori` er reservert. |
| `/om-oss/` | Om oss. |
| `/kontakt/` | Kontakt og skjemaet. |
| `/skisser-ditt-bygg/` | Skisseverktøyet. En delingslenke er `/skisser-ditt-bygg/?skisse=…`. |
| `/<adresse>/` | En egen side fra `content/pages/<adresse>.json`, laget av blokker i admin. |

Gamle lenker med `#prosjekt/<adresse>`, `#prosjekter`, `#omoss`, `#kontakt` og `#byggskisse` (også med `?skisse=`) virker fortsatt. Et lite skript på forsiden sender dem videre til den nye adressen. `lib/pages.mjs` har adressene.

## Filer

| Fil | Hva den gjør |
|-----|--------------|
| `index.html` | Malen: toppmenyen, bunnteksten, lysboksen for bilder og en blokk per side. Hver side beholder bare sin egen blokk. |
| `lib/render.mjs`, `lib/views/`, `lib/pages.mjs` | Lager én side av malen og innholdet: tekst, prosjektkort, prosjektsider, tittel og beskrivelse, og hvilke skript siden trenger. Byggingen og forhåndsvisningen i admin bruker de samme funksjonene. |
| `css/home-2026.css` | Stilene for alle sidene (`h26-`-klasser). `css/styles.css` har grunnstilene, `css/flight.css` dronefilmen og `css/sketch.css` skisseverktøyet. `sketch.css` lastes bare på `/skisser-ditt-bygg/`. |
| `js/app.js` | Menyen på mobil, søket i prosjektlisten og lysboksen for bilder. |
| `js/home-2026.js` | Dronefilmen på forsiden: kapitler, pause og spill av. |
| `js/sketch*.js`, `js/room-plan.js`, `js/zone-plan.js`, `js/openings.js`, `js/drawings.js` | Skisseverktøyet: 3D, plan og fasade, rom, åpninger, etasjer, PDF og delingslenke (`?skisse=`). Et bygg kan ha opptil fire bygningsdeler: hovedbygget og tilbygg som står inntil en vegg, eventuelt et eksisterende bygg. Geometrien for delene ligger i `js/sketch-bodies.js`. Målene på modellen kan dras for å endre størrelsen; regnestykket for det ligger i `js/sketch-resize.js`. Rom er frie rektangler i én bygningsdel på ett nivå (1. etasje, mesanin, 2. etasje, loft) og flyttes og endres direkte i planen og i den åpne 3D-modellen; gulvet ingen rom dekker, er den åpne hallen. Geometrien ligger i `js/room-plan.js`, trappene settes av seg selv i `js/sketch-stairs.js`, og `js/zone-plan.js` gjør om eldre skisser med soner til rom. PDF-en lages med pdf-lib i `js/vendor/`. |
| `js/inquiry.js`, `js/inquiry-send.js` | Kontaktskjemaet og steg 3 i skissen. Meldingen går først via Ferros egen sendetjeneste (`contact.inquiryEndpoint`), ellers via FormSubmit til `contact.inquiryEmail`. Feiler sendingen, lager skjemaet et e-postutkast. |
| `worker/` | Cloudflare Worker som sender forespørsler med vedlegg via Resend. Se [worker/README.md](worker/README.md). |
| `admin/` | Admin for innholdet. |
| `assets/` | Skrift, logo, dronefilmen i 1080p, 720p og 480p, og fotoene. Et foto `navn.webp` kan ha mindre kopier `navn-1280.webp` og `navn-640.webp` ved siden av seg. |
| `scripts/image-manifest.mjs` | Skriver `lib/asset-images.mjs` med størrelsen og de mindre kopiene til hvert foto. Kjør den når du legger til eller bytter et foto. Da får bildet `srcset`, `sizes`, `width` og `height`. |
| `demo/` | En egen kopi av siden med `noindex`. Den publiseres uendret på `/demo/`. |
| `server.js` | Eldre server som viser malen uten bygg, på port 8011. Bruk heller `npm run serve`. |
