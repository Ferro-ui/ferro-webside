# Admin for ferro-webside

Admin er en side på nettstedet der du endrer tekster, bilder og prosjekter uten å røre koden. Den ligger på
https://ferro-ui.github.io/ferro-webside/admin/

Vil du bare prøve den, åpner du https://ferro-ui.github.io/ferro-webside/admin/?mock=1. Det er demomodus. Der lagres ingenting.

## Slik fungerer det

- Alt innhold ligger som tekstfiler i repoet på GitHub:
  - `content/site.json`: innstillinger, meny, forside, Om oss og Kontakt.
  - `content/projects/<adresse>.json`: ett prosjekt per fil.
  - `content/pages/<adresse>.json`: egne sider du har laget under **Sider**, én fil per side.
  - `content/uploads/`: bilder du laster opp.
  - `content/drafts/`: utkast som ikke er publisert ennå.
- Admin leser og skriver disse filene direkte på GitHub med en nøkkel (et token) som du lager selv.
- Når du publiserer, bygger GitHub Actions nettstedet på nytt. Det tar omtrent ett minutt. Øverst i admin står «Publiseres …» og så «Publisert ✓».
- Forhåndsvisningen til høyre bruker den samme koden som byggingen. Det du ser der, er det som kommer ut på nettstedet.
- `index.html` i repoet er malen. Byggingen fyller inn innholdet og skriver én HTML-fil per side i `_site/`. Forhåndsvisningen viser siden du redigerer: forsiden, et prosjekt, Om oss eller Kontakt. Lenker i forhåndsvisningen åpner den andre siden der.

## Lag et token (én gang)

1. Logg inn på GitHub med en konto som har skrivetilgang til `Ferro-ui/ferro-webside`.
2. Åpne https://github.com/settings/personal-access-tokens/new (Settings → Developer settings → Fine-grained tokens → Generate new token).
3. Gi tokenet et navn, for eksempel «Ferro admin». Velg hvor lenge det skal gjelde, for eksempel 90 dager.
4. Under **Resource owner** velger du **Ferro-ui**. Krever organisasjonen godkjenning, må en eier godkjenne tokenet før det virker.
5. Under **Repository access** velger du **Only select repositories** og så **ferro-webside**.
   Ikke velg «Public repositories». Da kan tokenet bare lese, og publiseringen feiler.
6. Under **Permissions → Repository permissions** setter du:
   - **Contents: Read and write**, for å lagre og publisere.
   - **Actions: Read-only**, for å vise når nettstedet er publisert.
7. Trykk **Generate token** og kopier tokenet. Du får bare se det én gang.
8. Åpne admin og lim inn tokenet.

Tokenet lagres bare i den åpne fanen og forsvinner når du lukker den. Neste gang limer du det inn igjen. Ta vare på det i en passordbehandler.
Mister du tokenet, eller tror du noen andre har det, sletter du det på samme side på GitHub og lager et nytt.

## Lagre utkast og publisere

- **Lagre utkast** lagrer alle endringene dine i `content/drafts/`. Nettstedet endres ikke. Delen får merket «Utkast».
- **Publiser …** viser hva som blir publisert. Alt du krysser av, går ut samlet i én endring. Utkastene slettes samtidig.
- Felt med feil er merket med rødt. Det du publiserer, må være uten feil. Utkast kan lagres med feil.
- Hvert bilde trenger en kort tekst som beskriver det, for dem som ikke ser bildet.
- Ctrl + S (Cmd + S på Mac) lagrer utkast.
- Lukker du fanen før du har lagret, husker nettleseren endringene. Neste gang får du spørsmål om å hente dem inn igjen.

Repoet er offentlig. Utkast vises ikke på nettstedet, men alle som ser i repoet på GitHub, kan lese dem.

## Når noen andre har endret samtidig

Admin sjekker før hver lagring at ingen andre har endret de samme filene i mellomtiden. Har noen gjort det, får du meldingen «Innholdet er endret et annet sted».
Endringene dine er da tatt vare på i nettleseren. Trykk «Last inn på nytt», og hent dem inn igjen.
Har den andre endret andre filer enn deg, lagres endringen din uten spørsmål.

## Historikk

Trykk **Historikk** i en del eller i et prosjekt. Du ser alle tidligere versjoner av filen, både publiserte og utkast.
Velg en versjon for å se den i forhåndsvisningen. **Gjenopprett** legger den inn som en vanlig endring. Den gjelder først når du publiserer.

## Prosjekter

- **+ Nytt prosjekt** lager et skjult prosjekt. Fyll ut, slå på «Vis på nettstedet» og publiser.
- Slå av «Vis på nettstedet» for å skjule et prosjekt uten å slette det.
- **Slett prosjektet** fjerner filen med en gang, etter at du har bekreftet. Gamle versjoner finnes i historikken på GitHub.
- Rekkefølgen i listen er rekkefølgen på prosjektsiden. Dra et prosjekt i håndtaket ⋮⋮, eller bruk pilene.
- **Sorter** over listen viser prosjektene på en annen måte, bare i admin: «Nyeste bygg først», «Eldste bygg først», «Sist endret» eller «Navn A–Å». Du kan også vise én kategori eller søke på navn og sted.
- Er listen sortert på en annen måte enn nettstedet, kan du ikke flytte prosjekter. Trykk **Bruk denne rekkefølgen på nettstedet** hvis prosjektsiden skal få den nye rekkefølgen. Det blir en vanlig endring som gjelder når du publiserer, og **Angre** setter den tilbake.
- «Ferdigstilt» er året bygget sto ferdig, for eksempel 2023 eller 2026-10. Feltet vises ikke på nettstedet og brukes bare til sorteringen. Er det tomt, bruker admin det siste årstallet i «Byggetid» eller i faktaene. Prosjekter uten årstall kommer sist.
- «Endret» på hvert prosjekt er datoen filen sist ble endret. Det du har endret i dag, kommer først.

## Lister og rekkefølge

- Alle lister med rader kan sorteres: ansatte, trinn, byggtyper, faktaer, avsnitt, menyen og så videre. Dra raden i håndtaket ⋮⋮ og slipp den der streken viser. Esc avbryter.
- Pilene ↑ og ↓ gjør det samme fra tastaturet.
- Et prosjekt som vises på forsiden eller i dronefilmen, må være publisert.

## Egne sider

Under **Sider** lager du nye sider uten hjelp fra en utvikler. En side får sin egen adresse, for eksempel `/garasjer/`, og samme meny, bunn og utseende som resten av nettstedet.

- **+ Ny side** lager en skjult side. Fyll ut, slå på «Vis på nettstedet» og publiser.
- **Kopier** lager en skjult kopi som du kan bygge videre på. **Slett** fjerner siden etter at du har bekreftet.
- Siden bygges av blokker, ovenfra og ned. **+ Legg til blokk** gir deg disse:
  - **Tekst**: overskrift og avsnitt. En tom linje gir nytt avsnitt. Linjer som starter med «- » blir en punktliste.
  - **Bilde**: ett bilde med beskrivelse og bildetekst, vanlig bredde eller hele bredden.
  - **Bilde og tekst**: bildet til venstre eller til høyre for teksten.
  - **Bildegalleri**: flere bilder som åpnes større, akkurat som på prosjektsidene.
  - **Faktaliste**: rader med overskrift og verdi, som «Fakta» på prosjektene.
  - **Prosjekter**: prosjektkort fra en kategori, eller prosjekter du velger selv.
  - **Kontaktknapp**: det mørke feltet med «Send forespørsel» og «Ring».
- Hver blokk kan foldes sammen. Dra i ⋮⋮ for å flytte en blokk, ⧉ lager en kopi og ✕ fjerner den.
- Du kan ikke skrive HTML. Alt du skriver, vises som tekst.
- **Vis i menyen øverst** setter siden inn i menyen. «Plass i menyen» 1 betyr først.
- Noen adresser brukes av nettstedet selv og kan ikke brukes til en side, for eksempel `prosjekter`, `om-oss`, `kontakt`, `admin` og `kategori`.
- Publiserte sider kommer med i `sitemap.xml` og `llms.txt`.

## Forside, kategorier og bunntekst

- Under **Forside** endrer du også «Hva vi bygger», trinnene i «Slik jobber vi» og sitatene under «Kundene våre». Et sitat kan lenke til prosjektet det gjelder. Uten sitater vises ikke delen.
- Under **Kategorier** endrer du navnene på prosjektkategoriene og rekkefølgen på lenkene over prosjektlisten. **+ Ny kategori** lager en ny. En kategori kan bare fjernes når ingen prosjekter bruker den. Adressen til kategorisiden endres ikke når du bytter navn.
- Teksten under logoen nederst på hver side står under **Innstillinger**.

## Bilder

Admin gjør bildet mindre i nettleseren før det lastes opp. Det lagres som WebP på maks 2400 px, og i tillegg 1280 og 640 px for mobil.
Bildet lastes opp sammen med neste utkast eller publisering. Til da ligger det bare i nettleseren.

### Bildene til et prosjekt

Under **Bilder** i et prosjekt ser du hovedbildet først og så bildene i galleriet, som små ruter.

- **+ Legg til bilder** lar deg velge flere bilder på en gang. Du kan også dra bilder fra maskinen og slippe dem på rutene.
- Dra et bilde i håndtaket ⋮⋮ for å flytte det. Pilene ← og → gjør det samme.
- **Beskrivelse** er teksten for dem som ikke ser bildet. Den vises også i bildeviseren. Står feltet tomt, heter bildet «prosjektnavn, bilde 1» som før.
- **Bruk som hovedbilde** bytter plass på bildet og hovedbildet. Hovedbildet vises på prosjektkortet og øverst på prosjektsiden.
- **Utsnitt** velger hva som alltid skal synes når bildet beskjæres, for eksempel på prosjektkortet. Klikk på det viktigste i bildet, eller bruk piltastene, og trykk **Ferdig**. **Midt i bildet** tar utsnittet bort.
- **Oppsett for bildegalleriet**: «Rutenett» gir like store bilder. «Stort første bilde» gjør det første bildet dobbelt så stort.

## Demomodus

`admin/?mock=1` henter innholdet fra nettstedet og lar deg prøve alt: skrive, lagre utkast, publisere, se historikk og laste opp bilder. Ingenting sendes til GitHub. Øverst står «Demomodus – endringer lagres ikke».

## Begrensninger

- Repoet er offentlig, også utkast og bilder.
- Det tar omtrent ett minutt fra du publiserer til nettstedet er oppdatert.
- `robots.txt` virker bare på roten av et domene. Med eget domene begynner den å virke.
- Byggingen stopper hvis innholdet har feil. Da blir den forrige versjonen av nettstedet stående. Feilen står i loggen under Actions på GitHub.
- Bare én person bør redigere den samme delen om gangen.
- Skjemaet på kontaktsiden og steg 3 i «Skisser ditt bygg» sender henvendelsen via FormSubmit (formsubmit.co) til «Mottaker for forespørsler» under Kontakt. Nettstedet lagrer ingenting selv; FormSubmit oppbevarer innsendinger i 30 dager. En ny mottakeradresse må bekreftes én gang via e-posten FormSubmit sender. Feiler sendingen, eller har den besøkende lagt ved tegninger, får hun et e-postutkast i stedet.

## For utviklere

- `node --test tests/*.test.mjs` kjører testene.
- `node scripts/build.mjs` bygger `_site/`.
- `node scripts/serve.mjs` viser `_site/` på http://127.0.0.1:8030/ferro-webside/.
- `lib/schema.mjs` beskriver alle felt og regler. Admin, byggingen og testene bruker den.
- `lib/render.mjs` fyller malen. Admin og byggingen bruker den.
- `lib/views/page.mjs` lager egne sider av blokkene. Blokkene står i `BLOCKS` i `lib/schema.mjs`.
- `admin/sortable.js` er dra-og-slipp for alle lister i admin. `lib/project-sort.mjs` sorterer prosjektlisten.
- `lib/gallery.mjs` leser bildene i et galleri, både som sti og som `{src, alt, focus}`.
- `scripts/seed.mjs` laget `content/` fra det gamle nettstedet. Den trengs ikke igjen.
