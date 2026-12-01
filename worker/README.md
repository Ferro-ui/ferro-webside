# Ferro sendetjeneste (Cloudflare Worker)

Workeren tar imot forespørsler fra nettsiden (kontaktskjemaet og «Skisser ditt bygg») og sender dem som én e-post til Ferro via Resend. Skisse-PDF og tegninger kommer med som vedlegg. Det tar noen sekunder, ikke minutter som med FormSubmit.

Adresse etter publisering: `https://ferro-inquiry.<underdomene>.workers.dev`, der underdomenet er Cloudflare-kontoens eget. Legg adressen med `/inquiry` til slutt i feltet «Adresse for rask sending» under Kontakt i admin.

- `GET /health` svarer `{"ok":true,"configured":true|false}`. `configured` er `false` til nøkkelen er lagt inn.
- `POST /inquiry` tar imot skjemaet. Mottakeren står fast i Workeren og kan ikke endres fra nettsiden.

Nettsiden bruker Workeren når feltet «Adresse for rask sending (valgfritt)» under Kontakt i admin er fylt ut. Svarer Workeren `not_configured`, ikke svarer eller får en feil, sender nettsiden via FormSubmit som før. Ingen forespørsler går tapt mens nøkkelen mangler.

## Legg inn Resend-nøkkelen

1. Lag en konto på [resend.com](https://resend.com). Bruk e-postadressen som skal få forespørslene (se under).
2. Lag en API-nøkkel i Resend under «API Keys» (tilgang «Sending access» holder).
3. Kjør i mappen `worker/`:

   ```sh
   npx -y wrangler@latest secret put RESEND_API_KEY
   ```

   Lim inn nøkkelen når du blir spurt. Workeren bruker den med en gang, du trenger ikke publisere på nytt.
4. Sjekk at `https://ferro-inquiry.<underdomene>.workers.dev/health` svarer `"configured":true`, og send en test fra nettsiden.

## Testavsender og hvorfor domenet bør verifiseres

Til et domene er verifisert, sender Workeren fra Resends testadresse `onboarding@resend.dev`. Den når **bare e-postadressen til eieren av Resend-kontoen**. Resend gjør det slik for å hindre spam fra adresser som ingen har bevist at de eier. Er kontoen laget med en annen adresse enn mottakeren, avviser Resend e-posten. Workeren svarer da `send_failed`, og nettsiden sender via FormSubmit i stedet.

Slik verifiserer du domenet (for eksempel `ferrostal.no`):

1. I Resend: «Domains» → «Add domain» → skriv `ferrostal.no`.
2. Resend viser noen DNS-poster: en TXT-post for DKIM (`resend._domainkey`), og en MX- og en TXT-post (SPF) for et underdomene som `send`. Legg dem inn der domenet har DNS (hos domeneleverandøren). Ikke rør MX-postene for selve `ferrostal.no`, de styrer den vanlige e-posten.
3. Trykk «Verify» i Resend. Det kan ta fra minutter til noen timer.
4. Bytt avsender i `wrangler.toml`, for eksempel `MAIL_FROM = "Ferro nettside <nettside@ferrostal.no>"`, og publiser (se under).

Når domenet er verifisert, kan Workeren sende til hvilken som helst mottaker.

## Bytt mottaker eller avsender

Begge står under `[vars]` i `wrangler.toml`:

- `MAIL_TO`: mottakeren. Flere adresser skilles med komma.
- `MAIL_FROM`: avsenderen, for eksempel `Ferro nettside <nettside@ferrostal.no>`.
- `ALLOWED_ORIGINS`: sidene som får sende til Workeren.

Publiser endringen fra mappen `worker/`:

```sh
npx -y wrangler@latest deploy
```

Svar-til-adressen i e-posten er alltid kundens adresse, så «Svar» i e-postprogrammet går rett til kunden.

## Grenser

- Navn og gyldig e-post må være med.
- Maks 6 filer og 15 MB til sammen. Tillatt: PDF, PNG, JPG, WebP, DXF, DWG og IFC. PDF, bilder og IFC sjekkes mot innholdet, ikke bare filnavnet.
- Maks 5 forespørsler per IP-adresse på 10 minutter (i tillegg en grense i Cloudflare på 5 per minutt). Over grensen svarer Workeren `rate_limited`, og nettsiden ber kunden prøve igjen om noen minutter.
- Det skjulte feltet `_honey` fanger roboter: er det fylt ut, svarer Workeren «ok» uten å sende noe.
- Feil fra Resend logges i Cloudflare (`npx -y wrangler@latest tail`), men vises ikke til kunden.

## Tester

```sh
node --test worker/test/*.test.mjs
```

Testene kjører uten nett og uten nøkkel. Resend er byttet ut med en etterligning.
