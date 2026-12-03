// The not-found page (404.html). GitHub Pages shows it for every unknown address, at any depth,
// so its links are page addresses with the base path (lib/render.mjs rewrites the # links).

export function notFoundView() {
  return `
      <header class="h26-page-head h26-shell">
        <div>
          <h1>Fant ikke siden</h1>
        </div>
        <p>Siden du leter etter, finnes ikke her. Prøv en av disse i stedet.</p>
      </header>
      <section class="h26-section h26-shell h26-build-layout"><div><h2>Gå videre</h2></div><ul class="h26-build-list"><li><a href="#hjem">Til forsiden<span aria-hidden="true">→</span></a></li><li><a href="#prosjekter">Se prosjektene våre<span aria-hidden="true">→</span></a></li><li><a href="#kontakt">Kontakt oss<span aria-hidden="true">→</span></a></li></ul></section>`
}
