# Ferro Stålentreprenør – nettside

Nettstedet til Ferro Stålentreprenør AS, en totalentreprenør for stålbygg til næring og landbruk.
Siden er ren HTML, CSS og JavaScript uten rammeverk og uten avhengigheter. Du trenger bare Node 22 eller nyere.

Publisert side: https://ferro-ui.github.io/ferro-webside/

## Slik henger det sammen

- Innholdet ligger i `content/`. `content/site.json` har innstillinger, meny, forside, Om oss og Kontakt. Hvert prosjekt har sin egen fil i `content/projects/`.
- `index.html` er malen. `node scripts/build.mjs` fyller malen med innholdet og legger det ferdige nettstedet i `_site/`.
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

## Skjermer

Siden bytter skjerm med adressen etter `#`: `#hjem`, `#byggskisse`, `#prosjekter`, `#prosjekter/<kategori>`, `#prosjekt/<adresse>`, `#omoss` og `#kontakt`.

## Filer

| Fil | Hva den gjør |
|-----|--------------|
| `index.html` | Malen: alle skjermene, toppmenyen, bunnteksten og lysboksen for bilder. |
| `lib/render.mjs`, `lib/views/` | Fyller malen med innholdet og skriver prosjektdataene til `_site/js/projects.js`. |
| `css/home-2026.css` | Stilene for alle skjermene (`h26-`-klasser). `css/styles.css` har grunnstilene, `css/flight.css` dronefilmen og `css/sketch.css` skisseverktøyet. |
| `js/app.js` | Bytter skjerm og viser prosjektlisten, søket, prosjektsidene og lysboksen. |
| `js/home-2026.js` | Dronefilmen på forsiden: kapitler, pause og spill av. |
| `js/sketch*.js`, `js/room-plan.js`, `js/zone-plan.js`, `js/openings.js`, `js/drawings.js` | Skisseverktøyet: 3D, plan og fasade, rom, åpninger, etasjer, PDF og delingslenke (`?skisse=`). PDF-en lages med pdf-lib i `js/vendor/`. |
| `js/inquiry.js`, `js/inquiry-send.js` | Kontaktskjemaet og steg 3 i skissen. Meldingen går først via Ferros egen sendetjeneste (`contact.inquiryEndpoint`), ellers via FormSubmit til `contact.inquiryEmail`. Feiler sendingen, lager skjemaet et e-postutkast. |
| `worker/` | Cloudflare Worker som sender forespørsler med vedlegg via Resend. Se [worker/README.md](worker/README.md). |
| `admin/` | Admin for innholdet. |
| `assets/` | Skrift, logo, dronefilmen i 1080p, 720p og 480p, og fotoene. Et foto `navn.webp` kan ha mindre kopier `navn-1280.webp` og `navn-640.webp` ved siden av seg. |
| `scripts/image-manifest.mjs` | Skriver `lib/asset-images.mjs` med størrelsen og de mindre kopiene til hvert foto. Kjør den når du legger til eller bytter et foto. Da får bildet `srcset`, `sizes`, `width` og `height`. |
| `demo/` | En egen kopi av siden med `noindex`. Den publiseres uendret på `/demo/`. |
| `server.js` | Eldre server som viser malen uten bygg, på port 8011. Bruk heller `npm run serve`. |
