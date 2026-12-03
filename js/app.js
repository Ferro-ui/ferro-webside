/* ============================================================
   Ferro Stålentreprenør — shared page script
   Every page is its own HTML file (built by scripts/build.mjs), so this only adds:
     · the mobile menu
     · the skip link and the logo intro
     · the image lightbox on project pages
     · the search box on the project list
   The drone film lives in js/home-2026.js, the sketch tool in js/sketch.js.
   ============================================================ */
(function () {
  'use strict';

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ---- Lightbox (project pages) ---- */
  var lb = $('[data-lightbox]');
  var lbImg = $('[data-lightbox-img]');
  var galleryCells = [];
  var activeImage = 0;
  var galleryTitle = '';
  function showImage(index) {
    activeImage = (index + galleryCells.length) % galleryCells.length;
    lbImg.src = galleryCells[activeImage].dataset.src;
    lbImg.alt = galleryTitle + ', bilde ' + (activeImage + 1);
    $('[data-position]', lb).textContent = (activeImage + 1) + ' / ' + galleryCells.length;
    if (galleryCells.length > 1) new Image().src = galleryCells[(activeImage + 1) % galleryCells.length].dataset.src; // the next photo is ready when the visitor moves on
  }
  function openLightbox(cell) {
    var gallery = cell.closest('.h26-gallery');
    galleryCells = $all('[data-gallery-img]', gallery);
    galleryTitle = gallery.dataset.title || document.title;
    showImage(galleryCells.indexOf(cell));
    $('[data-prev]', lb).hidden = $('[data-next]', lb).hidden = galleryCells.length < 2;
    cell.focus({preventScroll: true});
    lb.showModal();
  }
  if (lb && $('[data-gallery-img]')) {
    $('.lightbox__close', lb).onclick = function () { lb.close(); };
    $('[data-prev]', lb).onclick = function () { showImage(activeImage - 1); };
    $('[data-next]', lb).onclick = function () { showImage(activeImage + 1); };
    lb.addEventListener('click', function (event) { if (event.target === lb) lb.close(); });
    lb.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') { event.preventDefault(); lb.close(); return; }
      if (event.key === 'ArrowLeft') showImage(activeImage - 1);
      if (event.key === 'ArrowRight') showImage(activeImage + 1);
    });
    var startTouch;
    lbImg.addEventListener('touchstart', function (event) {
      startTouch = event.touches.length === 1 ? event.touches[0] : null;
    }, {passive: true});
    lbImg.addEventListener('touchend', function (event) {
      if (!startTouch) return;
      var dx = event.changedTouches[0].clientX - startTouch.clientX;
      var dy = event.changedTouches[0].clientY - startTouch.clientY;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) showImage(activeImage + (dx < 0 ? 1 : -1));
      startTouch = null;
    }, {passive: true});
    $all('[data-gallery-img]').forEach(function (cell) {
      cell.addEventListener('click', function () { openLightbox(cell); });
    });
  }

  /* ---- Search on the project list. The cards are in the page; the search hides the ones that do not match. ---- */
  var search = $('#project-search');
  if (search) {
    var items = $all('[data-proj-grid] [data-search]');
    var empty = $('[data-proj-grid] [data-empty]');
    var count = $('[data-result-count]');
    var rows = $('.h26-project-rows');
    var filter = function () {
      var terms = search.value.trim().toLocaleLowerCase('nb').split(/\s+/);
      var shown = 0;
      items.forEach(function (item) {
        var match = terms.every(function (term) { return item.dataset.search.indexOf(term) >= 0; });
        item.hidden = !match;
        if (match) shown++;
      });
      if (rows) rows.hidden = !$all('[data-search]', rows).some(function (row) { return !row.hidden; });
      if (empty) empty.hidden = shown > 0;
      count.textContent = shown + (shown === 1 ? ' prosjekt' : ' prosjekter');
    };
    search.addEventListener('input', filter);
    // On the full list "Vis alle prosjekter" clears the search; on a category page it opens the full list.
    if (empty) $('[data-reset-search]', empty).addEventListener('click', function (event) {
      if ($('.portfolio-categories [aria-current]:not(:first-child)')) return;
      event.preventDefault();
      search.value = '';
      filter();
      search.focus();
    });
    if (search.value) filter(); // the browser may restore the text when the visitor comes back
  }

  /* ---- Mobile menu ---- */
  var nav = $('#ferro-menu'), menuToggle = $('[data-menu-toggle]');
  function setMenuLabel(open) { menuToggle.innerHTML = open ? 'Lukk <span aria-hidden="true">✕</span>' : 'Meny <span aria-hidden="true">☰</span>'; }
  function closeMenu() { nav.classList.remove('menu-open'); menuToggle.setAttribute('aria-expanded', 'false'); setMenuLabel(false); }
  menuToggle.onclick = function () {
    var open = nav.classList.toggle('menu-open');
    menuToggle.setAttribute('aria-expanded', open);
    setMenuLabel(open);
  };
  nav.addEventListener('click', closeMenu);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && nav.classList.contains('menu-open')) { closeMenu(); menuToggle.focus(); }
  });

  /* ---- Skip link and logo intro ---- */
  $('.skip-link').addEventListener('click', function (event) {
    event.preventDefault();
    $('#innhold').focus();
  });
  var root = document.documentElement;
  if (root.classList.contains('logo-intro')) setTimeout(function () { root.classList.remove('logo-intro'); }, 1600);
})();
