/* ============================================================
   Ferro Stålentreprenør — front-end runtime
   Small, dependency-free runtime for the site:
     · hash-routed single-page navigation between the 6 screens
     · logo intro clean-up
     · project grid + project-detail rendering from data
     · image lightbox
     · helpers for inline styles in project content:
       inline-style normalization, data-hover / data-focus merging
   The drone film lives in js/home-2026.js.
   ============================================================ */
(function () {
  'use strict';

  /* ---- tiny helpers ---- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ============================================================
     Inline-style normalization.
     The responsive rules match the CSSOM-serialized form of inline
     styles, e.g. [style*="grid-template-columns: 1fr 1fr"].
     Re-serializing every [style] at startup guarantees that form,
     so the @media rules apply however the markup was written.
     ============================================================ */
  function normalize(root) {
    if (!root) return;
    $all('[style]', root).forEach(function (el) {
      el.setAttribute('style', el.style.cssText);
    });
  }

  /* ============================================================
     Hover / focus styles (data-hover / data-focus)
     ============================================================ */
  function bindHoverFocus(root) {
    if (!root) return;
    $all('[data-hover]', root).forEach(function (el) {
      if (el._hoverBound) return;
      el._hoverBound = true;
      var hover = el.getAttribute('data-hover');
      el.addEventListener('mouseenter', function () {
        el.setAttribute('style', (el.getAttribute('style') || '') + ';' + hover);
      });
      el.addEventListener('mouseleave', function () {
        el.setAttribute('style', el._baseStyle || '');
      });
      // refresh the captured base each time we leave-clean, so active-state
      // changes elsewhere don't get clobbered
      el._captureBase = function () { el._baseStyle = el.getAttribute('style') || ''; };
      el._captureBase();
    });
    $all('[data-focus]', root).forEach(function (el) {
      if (el._focusBound) return;
      el._focusBound = true;
      var focus = el.getAttribute('data-focus');
      el._baseFocus = el.getAttribute('style') || '';
      el.addEventListener('focus', function () {
        el.setAttribute('style', el._baseFocus + ';' + focus);
      });
      el.addEventListener('blur', function () {
        el.setAttribute('style', el._baseFocus);
      });
    });
  }

  /* ============================================================
     Lightbox
     ============================================================ */
  var lb = $('[data-lightbox]');
  var lbImg = $('[data-lightbox-img]');
  var galleryCells = [];
  var activeImage = 0;
  function showImage(index) {
    activeImage = (index + galleryCells.length) % galleryCells.length;
    lbImg.src = galleryCells[activeImage].dataset.src;
    lbImg.alt = ferroProjects[state.detail].title + ', bilde ' + (activeImage + 1);
    $('[data-position]', lb).textContent = (activeImage + 1) + ' / ' + galleryCells.length;
    if (galleryCells.length > 1) new Image().src = galleryCells[(activeImage + 1) % galleryCells.length].dataset.src; // the next photo is ready when the visitor moves on
  }
  function openLightbox(cell) {
    galleryCells = $all('[data-gallery-img]', cell.closest('.h26-gallery'));
    showImage(galleryCells.indexOf(cell));
    $('[data-prev]', lb).hidden = $('[data-next]', lb).hidden = galleryCells.length < 2;
    cell.focus({preventScroll: true});
    lb.showModal();
  }
  $('.lightbox__close', lb).onclick = function () { lb.close(); };
  $('[data-prev]', lb).onclick = function () { showImage(activeImage - 1); };
  $('[data-next]', lb).onclick = function () { showImage(activeImage + 1); };
  lb.addEventListener('click', function (event) { if (event.target === lb) lb.close(); });
  lb.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      lb.close();
      return;
    }
    if (event.key === 'ArrowLeft') showImage(activeImage - 1);
    if (event.key === 'ArrowRight') showImage(activeImage + 1);
  });
  var startTouch;
  lbImg.addEventListener('touchstart', function (event) {
    startTouch = event.touches.length === 1 ? event.touches[0] : null;
  }, {passive:true});
  lbImg.addEventListener('touchend', function (event) {
    if (!startTouch) return;
    var dx = event.changedTouches[0].clientX - startTouch.clientX;
    var dy = event.changedTouches[0].clientY - startTouch.clientY;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) showImage(activeImage + (dx < 0 ? 1 : -1));
    startTouch = null;
  }, {passive:true});

  /* ============================================================
     Render: project grid (/prosjekter)
     ============================================================ */
  // srcset, width and height come from js/projects.js (ferroImageSets), when the build knows them.
  var SIZES = {card:'(max-width: 490px) 100vw, (max-width: 760px) 50vw, 33vw', wide:'(max-width: 1520px) 94vw, 1440px', small:'(max-width: 760px) 92vw, 560px'};
  // Gallery tiles: the column count follows the number of photos (see .h26-gallery in css/home-2026.css).
  function gallerySizes(count, i) {
    var full='92vw', half='46vw';
    var phone=count===1 || (i===0 && (count===3 || count===5 || count===7)) ? full : half;
    var tablet=(count===7 || count===8) ? (i===0 && count===7 ? full : half) : null;
    var cols=count===1 ? 1.5 : (count===2 || count===4) ? 2 : (count===7 || count===8) ? 4 : 3;
    var span=i===0 && (count===5 || count===7) ? 2 : 1;
    var share=span/cols, vw=Math.round(94*share), px=Math.round(1440*share);
    return '(max-width: 760px) '+phone+(tablet?', (max-width: 979px) '+tablet:'')+', (max-width: 1520px) '+vw+'vw, '+px+'px';
  }
  function picAttrs(url, sizes) {
    var set = (typeof ferroImageSets !== 'undefined' && ferroImageSets[url]) || {};
    return 'src="'+esc(url)+'"'+(set.srcset?' srcset="'+esc(set.srcset)+'" sizes="'+sizes+'"':'')+(set.w?' width="'+set.w+'" height="'+set.h+'"':'');
  }
  function card(project) {
    const image=project.hero ? '<img '+picAttrs(project.hero,SIZES.card)+' alt="" loading="lazy" decoding="async">' : '';
    return '<a class="h26-project h26-project-link" href="#prosjekt/'+project.slug+'">'+image+
      '<p class="h26-metadata">'+esc(project.sted)+' · '+esc(projectCategories[project.category])+'</p>'+
      '<h3>'+esc(project.title)+'</h3><p>'+esc(project.lead)+'</p></a>';
  }

  function row(project) {
    return '<a class="h26-project-row" href="#prosjekt/'+project.slug+'"><span class="h26-row-title">'+esc(project.title)+'</span>'+
      '<span class="h26-row-meta">'+esc(project.sted)+' · '+esc(projectCategories[project.category])+'</span><span class="h26-row-lead">'+esc(project.lead)+'</span></a>';
  }

  function renderGrid() {
    const terms=$('#project-search').value.trim().toLocaleLowerCase('nb').split(/\s+/);
    const projects=ferroProjects.filter(p=>{
      const text=[p.title,p.sted,p.client,p.lead,projectCategories[p.category],p.slug.replaceAll('-',' ')].join(' ').toLocaleLowerCase('nb');
      return (!category || p.category===category) && terms.every(term=>text.includes(term));
    });
    // Projects with a photo fill the card grid; the rest follow as one list below it, so no row is ragged.
    const withPhoto=projects.filter(p=>p.hero), without=projects.filter(p=>!p.hero);
    const rows=without.length ? '<div class="h26-project-rows">'+(withPhoto.length?'<h3 class="h26-rows-title">Flere prosjekter</h3>':'')+without.map(row).join('')+'</div>' : '';
    $('[data-proj-grid]').innerHTML=projects.length ? withPhoto.map(card).join('')+rows
      : '<p class="h26-empty">Ingen prosjekter passer til søket. <a href="#prosjekter" data-reset-search>Vis alle prosjekter</a></p>';
    $('[data-result-count]').textContent=projects.length+(projects.length===1?' prosjekt':' prosjekter');
    $all('[data-category]').forEach(link=>link.setAttribute('aria-current',link.dataset.category===category?'true':'false'));
  }

  function detailHTML(d) {
    const extra=d.facts||{};
    const facts={Sted:d.sted,...(Object.hasOwn(extra,'Bruk')?{}:{Kategori:projectCategories[d.category]}),...(d.client?{Byggherre:d.client}:{}),...extra,...(d.byggetid?{Byggetid:d.byggetid}:{})};
    const factRows=Object.entries(facts).map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('');
    const categoryLink='<a class="h26-text-link" href="#prosjekter/'+d.category+'">Flere bygg i kategorien '+esc(projectCategories[d.category])+' <span aria-hidden="true">→</span></a>';
    const heroSet=(typeof ferroImageSets!=='undefined' && ferroImageSets[d.hero]) || {};
    const small=heroSet.w && heroSet.w<1000; // a small upload is shown at its own size, not stretched to the page width
    const hasText=(d.body && d.body.length) || (d.specs && d.specs.length);
    const heroImg=d.hero?'<img class="h26-detail-hero'+(small?' h26-detail-hero--small':'')+'" '+picAttrs(d.hero,small?SIZES.small:SIZES.wide)+' alt="'+esc(d.heroAlt || d.title+' i '+d.sted)+'" decoding="async" fetchpriority="high">':'';
    const photo=d.hero && small?'<div class="h26-detail-photo">'+heroImg+'</div>':'', withPhoto=photo?' h26-detail-body--with-photo':'';
    const rank=p=>Number(p.category===d.category)*2+Number(!!p.hero);
    const related=ferroProjects.filter(p=>p!==d).sort((a,b)=>rank(b)-rank(a)).slice(0,3);
    return '<nav class="h26-shell h26-detail-top path-links" aria-label="Brødsmuler"><a href="#hjem">Forside</a> / <a href="#prosjekter">Prosjekter</a> / <span aria-current="page">'+esc(d.title)+'</span></nav>'+
      '<header class="h26-page-head h26-shell"><h1>'+esc(d.headline || d.title)+'</h1><p>'+esc(d.lead)+'</p></header>'+
      (d.hero && !small?'<div class="h26-shell">'+heroImg+'</div>':'')+
      (hasText
        ? '<section class="h26-section h26-shell h26-detail-body'+withPhoto+'">'+photo+'<div class="h26-detail-text">'+(d.body || []).map(p=>'<p>'+esc(p)+'</p>').join('')+
          (d.specs && d.specs.length?'<h2>Leveransen</h2><ul class="h26-build-list h26-spec-list">'+d.specs.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ul>':'')+
          categoryLink+'</div><aside><h2>Fakta</h2><dl class="h26-facts">'+factRows+'</dl></aside></section>'
        : '<section class="h26-section h26-shell h26-detail-body h26-detail-body--compact'+withPhoto+'" aria-label="Fakta">'+photo+'<div class="h26-facts-block"><dl class="h26-facts h26-facts--row">'+factRows+'</dl>'+categoryLink+'</div></section>')+
      (d.gallery?'<section class="h26-shell h26-detail-gallery" aria-label="Bildegalleri"><h2>Bildegalleri</h2><div class="h26-gallery" data-count="'+d.gallery.length+'">'+d.gallery.map((u,i)=>'<button type="button" class="h26-gallery-item" data-gallery-img data-src="'+esc(u)+'" aria-label="Vis bilde '+(i+1)+' fra '+esc(d.title)+'"><img '+picAttrs(u,gallerySizes(d.gallery.length,i))+' alt="" loading="lazy" decoding="async"></button>').join('')+'</div></section>':'')+
      (d.quote?'<figure class="h26-shell detail-quote"><blockquote>«'+esc(d.quote.text)+'»</blockquote><figcaption>'+esc(d.quote.name)+' · '+esc(d.quote.org)+'</figcaption></figure>':'')+
      '<section class="h26-section h26-shell"><div class="h26-section-head"><h2>Flere prosjekter</h2><a class="archive-link" href="#prosjekter">Se alle prosjekter <span aria-hidden="true">→</span></a></div><div class="h26-project-list">'+related.map(card).join('')+'</div></section>'+
      '<section class="h26-contact"><div class="h26-section h26-shell h26-contact-layout"><h2>Har du et lignende prosjekt?</h2><div class="h26-contact-links"><a class="h26-button h26-button-light" href="#byggskisse">Skisser ditt bygg <span aria-hidden="true">→</span></a><a class="h26-button h26-button-quiet" href="tel:+4795837123" data-contact="phone" data-prefix="Ring ">Ring 958 37 123</a></div></div></section>';
  }

  function renderDetail(i) {
    var host = $('[data-screen="prosjekt"]');
    host.innerHTML = detailHTML(ferroProjects[i]);
    if (window.ferroApplyContact) window.ferroApplyContact(host);
    normalize(host);
    bindHoverFocus(host);
    // gallery clicks → lightbox
    $all('[data-gallery-img]', host).forEach(function (cell) {
      cell.addEventListener('click', function () { openLightbox(cell); });
    });
  }

  /* ============================================================
     Router / screen state
     ============================================================ */
  var state = { page: 'home', detail: null };
  var pageForHash = { '': 'home', home: 'home', hjem: 'home', byggskisse: 'byggskisse', skisse: 'byggskisse', prosjekter: 'prosjekter', omoss: 'omoss', 'om-oss': 'omoss', kontakt: 'kontakt' };

  let category='';
  $('#project-search').addEventListener('input',renderGrid);
  $('[data-proj-grid]').addEventListener('click',e=>{
    if(!e.target.closest('[data-reset-search]')) return;
    e.preventDefault();
    $('#project-search').value='';
    if(location.hash!=='#prosjekter') location.hash='#prosjekter';
    else {category='';renderGrid();}
  });
  const nav=$('#ferro-menu'),menuToggle=$('[data-menu-toggle]');
  function setMenuLabel(open){menuToggle.innerHTML=open?'Lukk <span aria-hidden="true">✕</span>':'Meny <span aria-hidden="true">☰</span>';}
  function closeMenu(){nav.classList.remove('menu-open');menuToggle.setAttribute('aria-expanded','false');setMenuLabel(false);}
  menuToggle.onclick=()=>{
    const open=nav.classList.toggle('menu-open');menuToggle.setAttribute('aria-expanded',open);setMenuLabel(open);
  };
  nav.addEventListener('click',closeMenu);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && nav.classList.contains('menu-open')){closeMenu();menuToggle.focus();}
  });
  function render() {
    var active = state.detail != null ? 'prosjekt' : state.page;
    $all('.screen').forEach(function (s) {
      s.classList.toggle('is-active', s.getAttribute('data-screen') === active);
    });
    // every screen currently renders in the light theme (the 2026 home is light-only)
    document.documentElement.toggleAttribute('data-legacy', true);
    document.documentElement.setAttribute('data-page', active);
    document.dispatchEvent(new CustomEvent('ferro-screen', { detail: active }));
    if (state.page === 'prosjekter' && state.detail == null) renderGrid();
    if (state.detail != null) renderDetail(state.detail);
    // nav highlight follows the page (stays on "Prosjekter" while a detail is open)
    $all('[data-nav]').forEach(function (link) {
      if (link.getAttribute('data-nav') === state.page) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  function scrollTop() {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  /* Back and forward return to where the visitor was on that screen.
     Each history entry gets a key in history.state; an entry that already has one is being revisited. */
  var savedScroll = {}, restoreY = null, entryKey = null, nextKey = Date.now();
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  function stampEntry() {
    if (history.state && history.state.ferroKey) return false;
    history.replaceState({ ferroKey: nextKey++ }, '');
    return true;
  }
  function onHashChange() {
    if (entryKey != null) savedScroll[entryKey] = window.scrollY;
    var fresh = stampEntry();
    entryKey = history.state.ferroKey;
    restoreY = fresh ? null : (savedScroll[entryKey] != null ? savedScroll[entryKey] : null);
    applyHash();
  }

  const homeTitle = document.title;
  var routeInitialized = false;
  function setPage(page, detail) {
    if (lb.open) lb.close();
    state.page = page;
    state.detail = detail == null ? null : detail;
    render();
    document.title = page === 'home' ? homeTitle : (state.detail != null ? ferroProjects[state.detail].title : $('.screen.is-active').dataset.screenLabel) + ' | Ferro Stålentreprenør';
    if (routeInitialized) $('#innhold').focus({preventScroll:true});
    routeInitialized = true;
    var y = restoreY; restoreY = null;
    if (y != null) window.scrollTo({ top: y, behavior: 'instant' });
    else scrollTop();
  }
  function applyHash() {
    var hash = location.hash.slice(1).toLowerCase();
    closeMenu();
    if (['bygg','prosess','ansatte'].includes(hash)) {
      setPage(hash==='ansatte'?'omoss':'home');
      requestAnimationFrame(function () {
        const section=document.getElementById(hash);
        const title=section.querySelector('h2');title.tabIndex=-1;title.focus({preventScroll:true});section.scrollIntoView({behavior:'instant'});
      });
      return;
    }
    if(hash==='prosjekter' || (hash.startsWith('prosjekter/') && Object.hasOwn(projectCategories,hash.slice('prosjekter/'.length)))) {
      const next=hash.slice('prosjekter/'.length);
      if(category!==next || state.page!=='prosjekter') $('#project-search').value='';
      category=next;setPage('prosjekter');return;
    }
    var detail = ferroProjects.findIndex(function (p) { return hash === 'prosjekt/' + p.slug; });
    if (detail >= 0) setPage('prosjekter', detail);
    else setPage(pageForHash[hash] || 'home');
  }

  /* ============================================================
     Logo intro: the outline draws once, then the class is removed
     ============================================================ */
  function initLogoIntro() {
    var root = document.documentElement;
    if (!root.classList.contains('logo-intro')) return;
    setTimeout(function () { root.classList.remove('logo-intro'); }, 1600);
  }

  /* ============================================================
     Boot
     ============================================================ */
  $('.skip-link').addEventListener('click', function (event) {
    event.preventDefault();
    $('#innhold').focus();
  });
  initLogoIntro();
  window.addEventListener('hashchange', onHashChange);
  // A link to the screen you are already on fires no hashchange; render it again so it opens at the top.
  document.addEventListener('click', function (event) {
    var link = event.target.closest('a[href^="#"]');
    if (link && link.getAttribute('href') === location.hash && !document.getElementById(location.hash.slice(1))) {
      event.preventDefault();
      applyHash();
    }
  });
  stampEntry(); entryKey = history.state.ferroKey;
  applyHash();           // sets initial screen from the URL hash

})();
