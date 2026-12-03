(() => {
  const stage = document.querySelector('.flight');
  const film = stage.querySelector('video');
  const filmLink = stage.querySelector('[data-film-link]');
  const caption = stage.querySelector('[data-caption]');
  const toggle = stage.querySelector('[data-toggle]');
  const chapterBar = stage.querySelector('.flight-chapters');
  let chapters;
  const neighbors = stage.querySelectorAll('[data-neighbor]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const defaults = [
    {start:0, title:'Tokke Teknologipark · Dalen', slug:'tokke-teknologipark', photo:'tokke'},
    {start:3.29, title:'Skiensvegen 740 · Nome', slug:'skiensvegen-740', photo:'nome'},
    {start:7.31, title:'Folkestadvegen 3 · Bø', slug:'folkestadvegen-3', photo:'bo'},
    {start:11.66, title:'Coop Extra · Lunde', slug:'coop-extra-lunde', photo:'lunde'}
  ];
  let scenes;
  let current = 0, pending = null, inView = false, failed = false;
  let wantsPlay = !reduced.matches && !navigator.connection?.saveData;
  // The film starts loading only after the page has loaded and the browser is idle, so it does
  // not compete with the poster, the styles and the scripts. A click on the film starts it at once.
  let ready = false;
  const whenIdle = fn => 'requestIdleCallback' in window ? requestIdleCallback(fn, {timeout: 2000}) : setTimeout(fn, 200);
  const begin = () => whenIdle(() => { ready = true; syncPlayback(); });
  if (document.readyState === 'complete') begin(); else addEventListener('load', begin, {once: true});
  function loadFilm() {

    const width = film.clientWidth * Math.min(devicePixelRatio, 2);
    const src = scenes[current]?.video || window.ferroMainFilm || 'assets/video/hero-drone-v4-' + (width <= 900 ? 480 : width <= 1500 ? 720 : 1080) + '.mp4';
    if(film.getAttribute('src')!==src) film.src=src;
  }
  function syncPlayback() {
    if (!wantsPlay || !ready || !inView || document.hidden || failed) {
      film.pause();
      return;
    }
    loadFilm();
    film.play().catch(updateToggle);
  }
  function updateToggle() {
    toggle.setAttribute('aria-label', film.paused ? 'Spill av dronefilm' : 'Sett dronefilmen på pause');
    toggle.title = toggle.getAttribute('aria-label');
    stage.querySelector('[data-play-icon]').textContent = film.paused ? '▶' : 'Ⅱ';
  }
  function neighborIndex(button) {
    return (current + Number(button.dataset.neighbor) + scenes.length) % scenes.length;
  }
  function showScene(index) {
    current = index;
    const scene = scenes[index];
    filmLink.hidden=!scene;
    if(!scene) return;
    caption.textContent = scene.title;
    if (scene.href) filmLink.href = scene.href;
    chapters.forEach((button,i)=>button.setAttribute('aria-pressed',i===index));
    neighbors.forEach(button=>{
      const next = neighborIndex(button);
      button.setAttribute('aria-label','Vis '+scenes[next].title);
      button.querySelector('img').src = scenes[next].image || 'assets/flight/'+scenes[next].photo+'-640.webp';
    });
  }
  function seekPending() {
    if (pending === null || !film.readyState) return;
    const index = pending;
    pending = null;
    film.currentTime = scenes[index].start;
  }
  function selectScene(index) {
    failed=false;ready=true;
    showScene(index);
    pending = index;
    film.preload = 'auto';
    loadFilm();
    seekPending();
    syncPlayback();
  }
  function configureScenes(items) {
    scenes=items;
    film.loop=!items.some(scene=>scene.video);
    pending=null;
    chapters=scenes.map((scene,i)=>{
      const button=document.createElement('button');
      button.type='button';button.dataset.chapter=i;button.textContent=scene.label;
      button.onclick=()=>selectScene(i);
      return button;
    });
    chapterBar.replaceChildren(...chapters);
    chapterBar.hidden=failed || scenes.length<2;
    neighbors.forEach(button=>{button.disabled=failed || scenes.length<2;button.hidden=scenes.length<2;});
    showScene(Math.max(0,scenes.findLastIndex(scene=>!scene.video && film.currentTime>=scene.start)));
  }
  const initialLabels=Array.from(chapterBar.children,b=>b.textContent);
  configureScenes(window.ferroHomeScenes ?? defaults.map((scene,i)=>({...scene,label:initialLabels[i]})));
  stage.addEventListener('ferro-scenes',event=>configureScenes(event.detail));
  neighbors.forEach(button=>button.onclick=()=>selectScene(neighborIndex(button)));
  toggle.onclick = () => { wantsPlay = film.paused; ready = true; syncPlayback(); };
  film.addEventListener('loadedmetadata', seekPending);
  film.addEventListener('seeked', () => film.classList.add('ready'));
  film.addEventListener('playing', () => { film.classList.add('ready'); updateToggle(); });
  film.addEventListener('pause',updateToggle);
  film.addEventListener('timeupdate', () => {
    if(pending!==null || scenes[current]?.video) return;
    const index = scenes.findLastIndex(scene=>!scene.video && film.currentTime>=scene.start);
    if (index >= 0 && index !== current) showScene(index);
  });
  film.addEventListener('ended',()=>{if(scenes.length && wantsPlay) selectScene((current+1)%scenes.length)});
  film.addEventListener('error', () => {
    failed = true;
    film.classList.remove('ready');
    updateToggle();
  });
  reduced.addEventListener('change', () => { if (reduced.matches) { wantsPlay = false; syncPlayback(); } });
  document.addEventListener('visibilitychange',syncPlayback);
  new IntersectionObserver(([entry])=>{inView=entry.isIntersecting;syncPlayback();},{threshold:.05}).observe(film);
  toggle.hidden = false;
  updateToggle();
})();
