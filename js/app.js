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

  /* ---- Photo viewer (project pages) ----
     A native modal dialog: the browser keeps focus inside it and Esc closes it.
     The photo is first shown from the copy the page already has (640 or 1280 px) and is
     swapped for the full size when that has loaded, so there is never an empty frame. */
  var lb = $('[data-lightbox]');
  if (lb && $('[data-gallery-img]')) (function () {
    var stage = $('[data-lightbox-stage]', lb), strip = $('[data-lightbox-thumbs]', lb);
    var prevButton = $('[data-prev]', lb), nextButton = $('[data-next]', lb);
    var titleText = $('[data-lightbox-title]', lb), position = $('[data-position]', lb);
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    var cells = [], thumbs = [], index = 0, title = '', opener = null, current = null;
    var ready = {}; // full-size photos the browser has loaded

    function preload(url) {
      if (!url || ready[url]) return;
      var image = new Image();
      image.onload = function () { ready[url] = true; };
      image.src = url;
    }
    // The copy of the photo the page already shows, else the 640 px copy.
    function quickCopy(cell) {
      var image = $('img', cell);
      return (image && image.complete && image.naturalWidth && image.currentSrc) || cell.dataset.thumb || cell.dataset.src;
    }
    function decoded(image) { return image.decode ? image.decode().catch(function () {}) : Promise.resolve(); }

    function show(next, instant) {
      var count = cells.length;
      index = (next + count) % count;
      var cell = cells[index], full = cell.dataset.src;
      var image = document.createElement('img');
      image.className = 'lightbox__img';
      image.alt = cell.dataset.alt || title + ', bilde ' + (index + 1);
      image.draggable = false;
      image.src = ready[full] ? full : quickCopy(cell);
      current = image;
      stage.appendChild(image);
      decoded(image).then(function () {
        if (current !== image) return; // the visitor has already moved on
        image.classList.add('is-shown');
        $all('.lightbox__img', stage).forEach(function (old) {
          if (old === image) return;
          old.classList.remove('is-shown');
          setTimeout(function () { old.remove(); }, reduce.matches ? 0 : 200);
        });
      });
      if (!ready[full]) {
        var big = new Image();
        big.src = full;
        decoded(big).then(function () {
          if (!big.naturalWidth) return;
          ready[full] = true;
          if (current === image) image.src = full;
        });
      }
      if (count > 1) { preload(cells[(index + 1) % count].dataset.src); preload(cells[(index - 1 + count) % count].dataset.src); }
      position.innerHTML = '<span aria-hidden="true">' + (index + 1) + ' / ' + count + '</span><span class="visually-hidden">Bilde ' + (index + 1) + ' av ' + count + '</span>';
      thumbs.forEach(function (thumb, n) {
        if (n === index) thumb.setAttribute('aria-current', 'true'); else thumb.removeAttribute('aria-current');
      });
      var active = thumbs[index];
      if (active && strip.clientWidth) strip.scrollTo({left: active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2, behavior: instant || reduce.matches ? 'auto' : 'smooth'});
    }

    function lockPage(on) {
      var root = document.documentElement;
      if (on) {
        var bar = window.innerWidth - root.clientWidth; // keep the page still when its scrollbar goes away
        root.classList.add('lightbox-open');
        if (bar > 0) root.style.paddingRight = bar + 'px';
      } else {
        root.classList.remove('lightbox-open');
        root.style.paddingRight = '';
      }
    }

    function open(cell) {
      var gallery = cell.closest('.h26-gallery');
      cells = $all('[data-gallery-img]', gallery);
      title = gallery.dataset.title || document.title;
      titleText.textContent = title;
      opener = cell;
      var many = cells.length > 1;
      prevButton.hidden = nextButton.hidden = strip.hidden = position.hidden = !many;
      strip.textContent = '';
      thumbs = many ? cells.map(function (c, n) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'lightbox__thumb';
        button.setAttribute('aria-label', 'Vis bilde ' + (n + 1));
        var image = document.createElement('img');
        image.src = c.dataset.thumb || c.dataset.src;
        image.alt = '';
        image.decoding = 'async';
        button.appendChild(image);
        button.addEventListener('click', function () { if (n !== index) show(n); });
        strip.appendChild(button);
        return button;
      }) : [];
      stage.textContent = '';
      current = null;
      lockPage(true);
      lb.showModal();
      show(cells.indexOf(cell), true);
    }

    lb.addEventListener('close', function () {
      lockPage(false);
      stage.textContent = '';
      current = null;
      if (!opener) return;
      opener.focus({preventScroll: true});
      var box = opener.getBoundingClientRect();
      if (box.top < 0 || box.bottom > window.innerHeight) opener.scrollIntoView({block: 'center', behavior: reduce.matches ? 'auto' : 'smooth'});
    });

    $('.lightbox__close', lb).addEventListener('click', function () { lb.close(); });
    prevButton.addEventListener('click', function () { show(index - 1); });
    nextButton.addEventListener('click', function () { show(index + 1); });
    lb.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') { event.preventDefault(); lb.close(); return; }
      if (cells.length < 2) return;
      if (event.key === 'ArrowLeft') { event.preventDefault(); show(index - 1); }
      if (event.key === 'ArrowRight') { event.preventDefault(); show(index + 1); }
    });

    // Where the photo is drawn inside its box (object-fit: contain leaves dark bands around it).
    function photoBox(image) {
      var box = image.getBoundingClientRect(), w = image.naturalWidth, h = image.naturalHeight;
      if (!w || !h) return box;
      var scale = Math.min(box.width / w, box.height / h);
      var width = w * scale, height = h * scale;
      return {left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width: width, height: height};
    }
    function spot(event) {
      if (!current || event.target !== current) return 'outside';
      var r = photoBox(current), x = event.clientX - r.left, y = event.clientY - r.top;
      if (x < 0 || y < 0 || x > r.width || y > r.height) return 'outside';
      if (cells.length < 2) return 'middle';
      return x < r.width / 3 ? 'prev' : x > r.width * 2 / 3 ? 'next' : 'middle';
    }
    // A click on the dark area closes; on the photo's left or right third it steps.
    lb.addEventListener('click', function (event) {
      if (event.target !== lb && event.target !== stage && event.target !== current) return;
      var where = event.target === current ? spot(event) : 'outside';
      if (where === 'outside') lb.close();
      else if (where === 'prev') show(index - 1);
      else if (where === 'next') show(index + 1);
    });
    stage.addEventListener('mousemove', function (event) {
      var where = spot(event);
      stage.style.cursor = where === 'prev' ? 'w-resize' : where === 'next' ? 'e-resize' : where === 'middle' ? 'default' : '';
    });

    // Swipe on touch screens: the photo follows the finger a little, then steps.
    var touch = null;
    stage.addEventListener('touchstart', function (event) {
      touch = event.touches.length === 1 && cells.length > 1 ? {x: event.touches[0].clientX, y: event.touches[0].clientY, dx: 0, side: null} : null;
    }, {passive: true});
    stage.addEventListener('touchmove', function (event) {
      if (!touch || !current || event.touches.length !== 1) return;
      touch.dx = event.touches[0].clientX - touch.x;
      var dy = event.touches[0].clientY - touch.y;
      if (touch.side === null && (Math.abs(touch.dx) > 8 || Math.abs(dy) > 8)) touch.side = Math.abs(touch.dx) > Math.abs(dy);
      if (touch.side && !reduce.matches) { current.classList.add('is-dragging'); current.style.transform = 'translateX(' + touch.dx * 0.35 + 'px)'; }
    }, {passive: true});
    stage.addEventListener('touchend', function () {
      if (!touch) return;
      var moved = touch.side && Math.abs(touch.dx) > 48, dx = touch.dx;
      if (current) { current.classList.remove('is-dragging'); if (!moved) current.style.transform = ''; }
      touch = null;
      if (moved) show(index + (dx < 0 ? 1 : -1));
    }, {passive: true});

    $all('[data-gallery-img]').forEach(function (cell) {
      cell.addEventListener('click', function () { open(cell); });
    });
  })();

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
