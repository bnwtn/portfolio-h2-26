/* ============================================================
   Billy Newton · Portfolio 2027 · idle skill tags
   After IDLE_MS without input the skill tags drop in under gravity
   (same behaviour as the 404 page). Once they have landed the cursor is a
   magnet: tags near it lift off, circle it and trail after it; a click
   scatters them and they fall again (a second click clears them). They can
   still be grabbed and thrown. Scrolling, a key press or a touch
   drops the floor so they fall away, then the idle clock restarts.
   Once someone grabs a tag the pile is theirs: it stays put to play with,
   until they click or tap anywhere off the tags, or double-click anywhere.
   Skipped on the cover (body.on-cover) and while a dialog is open.
   On the footer (body.on-end) the tags are black with two white.
   On Projects (#work) they wait until no project is hovered, clear
   when one is, and sit over a 50% black scrim for contrast.
   Never while a video is playing on screen; one starting clears them.
   On About and the Projects index the wait is 5s, to draw people in;
   inside a project deck (people are reading and watching) it is 15s.
   ============================================================ */
(() => {
  const IDLE_MS = 5000, ENGAGE_MS = 5000, PROJECT_IDLE_MS = 15000;   // About + Projects: quick, to drive engagement; decks get longer: people are reading and watching
  const MATTER = 'https://cdn.jsdelivr.net/npm/matter-js@0.20.0/build/matter.min.js';
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const TAGS = [
    ['Design Systems',        '#f55213', 'rgba(255,255,255,.4)'],
    ['User Experience',       '#ffffff', 'rgba(0,0,0,.2)'],
    ['Product Design',        '#1b1b1b', 'rgba(255,255,255,.4)'],
    ['Strategy',              '#ff1ad1', 'rgba(0,0,0,.2)'],
    ['Visual Design',         '#ff1ad1', 'rgba(0,0,0,.2)'],
    ['Motion',                '#1b1b1b', 'rgba(255,255,255,.4)'],
    ['AI Development',        '#f55213', 'rgba(255,255,255,.4)'],
    ['Automation',            '#ffffff', 'rgba(0,0,0,.2)'],
    ['Product Visualisation', '#ffffff', 'rgba(0,0,0,.2)'],
    ['Prototyping',           '#1b1b1b', 'rgba(255,255,255,.4)'],
  ];
  const FOOT_WHITE = new Set(['User Experience', 'Motion']);

  const css = document.createElement('style');
  css.textContent = `
.itags{position:fixed; inset:0; z-index:45; pointer-events:none; overflow:hidden}
.itag{
  position:absolute; left:0; top:0; pointer-events:auto; cursor:grab; user-select:none; -webkit-user-select:none; touch-action:none;
  --tf:max(calc(47.71 * min(100vw / 1400, 100svh / 1080)), 20px);
  padding:calc(var(--tf) * .5634); border-radius:calc(var(--tf) * .2465); white-space:nowrap;
  font:500 var(--tf)/.86 Inter, system-ui, sans-serif; letter-spacing:-.02em;
  background:var(--bg); color:var(--fg); visibility:hidden; will-change:transform;
}
.itag span{display:block; text-box:trim-both cap alphabetic}
.itag.drag{cursor:grabbing}
.itag.on{visibility:visible}
.itags-scrim{position:fixed; inset:0; z-index:44; pointer-events:none; background:rgba(0,0,0,.5); opacity:0; transition:opacity .6s cubic-bezier(.22,1,.36,1)}
.itags-scrim.on{opacity:1}`;
  document.head.appendChild(css);

  const layer = document.createElement('div');
  layer.className = 'itags'; layer.setAttribute('aria-hidden', 'true');
  const els = TAGS.map(([label]) => {
    const el = document.createElement('div'); el.className = 'itag';
    const s = document.createElement('span'); s.textContent = label; el.appendChild(s);
    layer.appendChild(el); return el;
  });
  const scrim = document.createElement('div'); scrim.className = 'itags-scrim';
  document.body.append(scrim, layer);

  const work = document.getElementById('work');
  const onWork = () => { if (!work) return false; const r = work.getBoundingClientRect(); return r.top <= innerHeight / 2 && r.bottom >= innerHeight / 2; };
  const playing = () => [...document.querySelectorAll('video')].some(v => {
    if (v.paused || v.ended) return false;
    const r = v.getBoundingClientRect();
    return r.width && r.height && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  });
  document.addEventListener('playing', () => { if (world && playing()) world.clear(); }, true);
  const hovered = () => onWork() && !!work.dataset.art;
  // the footer drops its own labels, so these clear the moment it arrives
  new MutationObserver(() => { if (world && document.body.classList.contains('on-end')) world.clear(true); }).observe(document.body, {attributes:true, attributeFilter:['class']});
  if (work) new MutationObserver(() => { if (world && work.dataset.art) world.clear(); }).observe(work, {attributes:true, attributeFilter:['data-art']});

  let world = null, timer, loading = null;
  const blocked = () => document.body.classList.contains('on-cover') || document.body.classList.contains('on-end') || document.querySelector('dialog[open]') || hovered() || playing();
  const wait = () => {
    if (document.body.dataset.solo) return PROJECT_IDLE_MS;
    const el = document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('section');
    if (!el) return IDLE_MS;
    if (el.classList.contains('deck')) return PROJECT_IDLE_MS;
    return el.id === 'about' || el.id === 'work' ? ENGAGE_MS : IDLE_MS;
  };
  const idle = () => { clearTimeout(timer); if (!world) timer = setTimeout(drop, wait()); };
  ['pointermove','pointerdown','keydown','wheel','touchstart','scroll'].forEach(t => addEventListener(t, idle, {passive:true}));
  // anything that moves the page clears the pile
  ['wheel','keydown','touchmove','scroll'].forEach(t => addEventListener(t, () => world && world.clear(), {passive:true}));
  // clicking off the tags always clears them, even a pile someone has played with
  // (unless the cursor is holding some in orbit: then the click scatters those first)
  addEventListener('pointerdown', e => { if (world && !e.target.closest?.('.itag') && !world.scatter(e)) world.clear(true); }, {passive:true});
  // a double click anywhere, the tags included, always clears them
  // (not when the clicks were grabs: quick grab-and-throws would read as a double click)
  let dragged = 0, downAt = null;
  addEventListener('pointerdown', e => { downAt = {x:e.clientX, y:e.clientY}; }, {passive:true, capture:true});
  addEventListener('pointermove', e => { if (downAt && e.buttons && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 6) dragged = performance.now(); }, {passive:true, capture:true});
  addEventListener('pointerup', () => { downAt = null; }, {passive:true, capture:true});
  addEventListener('dblclick', () => { if (world && performance.now() - dragged > 700) world.clear(true); });
  idle();

  const load = () => loading ||= window.Matter ? Promise.resolve() : new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = MATTER; s.onload = ok; s.onerror = no; document.head.appendChild(s);
  });

  function drop(){
    if (blocked()) return idle();
    load().then(() => { if (!world && !blocked()) world = physics(); }, () => {});
  }

  function paint(){
    const foot = document.body.classList.contains('on-end');
    TAGS.forEach(([label, bg, fg], i) => {
      const white = FOOT_WHITE.has(label);
      els[i].style.setProperty('--bg', foot ? (white ? '#fff' : '#000') : bg);
      els[i].style.setProperty('--fg', foot ? (white ? 'rgba(0,0,0,.2)' : 'rgba(255,255,255,.4)') : fg);
    });
  }

  function physics(){
    paint();
    scrim.classList.toggle('on', onWork());
    const {Engine, Bodies, Body, Composite, Constraint, Vector} = Matter;
    const engine = Engine.create({gravity:{y:1.1}});
    const TAG = 0x2, HAND = 0x4;
    const W = () => innerWidth, H = () => innerHeight, T = 400;
    let walls = [], floorOn = true, raf = 0, kept = false;
    const buildWalls = () => {
      Composite.remove(engine.world, walls);
      walls = [
        Bodies.rectangle(-T/2, H()/2 - H(), T, H() * 4, {isStatic:true}),
        Bodies.rectangle(W() + T/2, H()/2 - H(), T, H() * 4, {isStatic:true}),
      ];
      if (floorOn) walls.push(Bodies.rectangle(W()/2, H() + T/2, W() * 3, T, {isStatic:true}));
      Composite.add(engine.world, walls);
    };
    buildWalls();

    // shuffle the drop order so it reads differently every time
    const order = els.map(el => ({el, k:Math.random()})).sort((a, b) => a.k - b.k).map(o => o.el);
    const timers = [];
    // each tag gets its own lane across the width (shuffled, a little jitter) so they spread into a low pile instead of towering
    const lanes = order.map((_, i) => (i + .5) / order.length).sort(() => Math.random() - .5);
    let items = order.map((el, i) => {
      const w = el.offsetWidth, h = el.offsetHeight;
      const r = parseFloat(getComputedStyle(el).borderRadius) || 0;
      const u = lanes[i] + (Math.random() - .5) * .6 / order.length;
      const x = w/2 + u * Math.max(1, W() - w);
      const b = Bodies.rectangle(x, -h - 40, w, h, {
        chamfer:{radius:Math.min(r, h/2 - 1)}, collisionFilter:{category:TAG}, restitution:.12, friction:.6, frictionAir:.02, density:.0015,
        angle:(Math.random() - .5) * .4,                // a slight tilt, never on end
      });
      const base = b.inertia;
      Body.setInertia(b, base * 6);                    // resist flipping, so labels land readable
      Body.setAngularVelocity(b, (Math.random() - .5) * .008);
      // the calm settings are only for falling in: once landed (or grabbed) it is back to the lively, throwable feel
      const live = () => { if (b.isLive) return; b.isLive = true; b.frictionAir = .012; b.restitution = .25; b.friction = .5; Body.setInertia(b, base * 4); };
      return {el, b, w, h, at: i * 260, live};
    });
    const all = items.slice();
    items.forEach(it => timers.push(setTimeout(() => { Composite.add(engine.world, it.b); it.el.classList.add('on'); }, it.at), setTimeout(it.live, it.at + 1600)));

    // the pointer is a heavy invisible disc; steering it by velocity (not position)
    // lets Matter resolve real contacts, so moving through the pile shoves tags around
    const R = Math.max(18, 28 * Math.min(innerWidth / 1400, innerHeight / 1080));
    const hand = Bodies.circle(-999, -999, R, {collisionFilter:{category:HAND, mask:0}, density:.05, frictionAir:0, restitution:.2, inertia:Infinity});
    Composite.add(engine.world, hand);
    const ptr = {x:-999, y:-999, live:false};
    let grab = null;
    const handOn = on => { hand.collisionFilter.mask = on ? TAG : 0; };
    const onMove = e => {
      if (!ptr.live){ Body.setPosition(hand, {x:e.clientX, y:e.clientY}); Body.setVelocity(hand, {x:0, y:0}); ptr.live = true; }
      ptr.x = e.clientX; ptr.y = e.clientY;
      ptr.mouse = e.pointerType !== 'touch';
      if (grab && ptr.mouse && !(e.buttons & 1)) release();   // the button came up outside the window: let go
      if (grab) grab.c.pointA = {x:e.clientX, y:e.clientY}; else handOn(!ptr.mouse);   // the magnet replaces the shove for a mouse
    };
    const onLeave = () => { ptr.live = false; handOn(false); };

    // the magnet: a landed tag that comes within reach takes its own place in orbit around the cursor: four on an inner ellipse,
    // the rest on an outer one (wider than tall, as the tags are), all turning slowly. A damped spring pulls it to its place, its
    // weight is cancelled and it passes through the other tags. Forces are per unit of mass, in px / ms^2
    const G = 1.1e-3, K = 1.8e-5, C = .0056, MAX = .005;
    let offUntil = 0, turn = 0;
    const free = b => { if (floorOn) b.collisionFilter.mask = 0xFFFFFFFF; };
    const reach = () => Math.max(300, Math.min(innerWidth * .34, 600));
    const magnet = (now, dt) => {
      const on = ptr.live && ptr.mouse && !grab && floorOn && now > offUntil, R0 = reach();
      turn += dt;
      items.forEach((it, i) => {
        const b = it.b, was = it.held;
        it.held = on && !!b.isLive && Math.hypot(b.position.x - ptr.x, b.position.y - ptr.y) < (was ? R0 * 1.9 : R0);
        if (was !== it.held && it.held) b.collisionFilter.mask = 1; else if (was && !it.held) free(b);
        it.pull = it.held ? Math.min(1, (it.pull || 0) + dt / 500) : 0;      // picks up gently
        if (!it.held) return;
        const inner = i < 4, n = inner ? 4 : items.length - 4, a = (inner ? i : i - 4 + .5) / n * Math.PI * 2 + turn * (inner ? 7e-4 : 4.5e-4);
        let fx = -K * (b.position.x - ptr.x - Math.cos(a) * it.h * (inner ? 2.5 : 5)), fy = -K * (b.position.y - ptr.y - Math.sin(a) * it.h * (inner ? 1.7 : 3.4));
        const f = Math.hypot(fx, fy), q = f > MAX ? MAX / f : 1, m = b.mass * it.pull;
        fx = fx * q - C * b.velocity.x / 16.67; fy = fy * q - C * b.velocity.y / 16.67;
        Body.applyForce(b, b.position, {x:m * fx, y:m * (fy - G)});
        Body.setAngularVelocity(b, b.angularVelocity * .95 - Math.sin(b.angle - Math.max(-.3, Math.min(.3, b.velocity.x * .02))) * .003);   // stays readable, leans into a move
      });
    };
    const scatter = (e, held = items.filter(it => it.held)) => {
      if (!held.length) return false;
      offUntil = performance.now() + 1700;
      held.forEach(it => {
        const a = Math.atan2(it.b.position.y - e.clientY, it.b.position.x - e.clientX) + (Math.random() - .5) * .5, v = 20 + Math.random() * 12;
        Body.setVelocity(it.b, {x:Math.cos(a) * v, y:Math.sin(a) * v - 6}); Body.setAngularVelocity(it.b, (Math.random() - .5) * .16); it.held = false; it.pull = 0; free(it.b);
      });
      return true;
    };
    const steer = () => {
      if (!ptr.live) return Body.setPosition(hand, {x:-999, y:-999});
      const cap = 45, vx = (ptr.x - hand.position.x) * .6, vy = (ptr.y - hand.position.y) * .6;
      const m = Math.hypot(vx, vy), k = m > cap ? cap / m : 1;
      Body.setVelocity(hand, {x:vx * k, y:vy * k});
    };

    // grab and throw
    const downs = items.map(it => {
      const fn = e => {
        e.stopPropagation();
        const p = {x:e.clientX, y:e.clientY}, held = items.filter(o => o.held), was = kept;
        kept = true; it.live();
        const local = Vector.rotate(Vector.sub(p, it.b.position), -it.b.angle);
        grab = {it, p, held, was, t:performance.now(), c: Constraint.create({pointA:p, bodyB:it.b, pointB:Vector.rotate(local, it.b.angle), stiffness:.2, damping:.1, length:0})};
        Composite.add(engine.world, grab.c);
        it.el.classList.add('drag');
        handOn(false);                                 // the held tag goes where the pointer goes
        it.el.setPointerCapture(e.pointerId);
      };
      it.el.addEventListener('pointerdown', fn); return fn;
    });
    const release = e => { if (!grab) return; const g = grab; Composite.remove(engine.world, g.c); g.it.el.classList.remove('drag'); grab = null;
      // a plain click on a tag that was in orbit is a click on the orbit: scatter it
      if (e && e.type === 'pointerup' && g.held.length && performance.now() - g.t < 350 && Math.hypot(e.clientX - g.p.x, e.clientY - g.p.y) < 6){ kept = g.was; scatter(e, g.held); } };
    const onResize = () => {
      buildWalls();
      items.forEach(({b, w, h}) => {                   // keep everything on screen
        const x = Math.min(Math.max(b.position.x, w/2), W() - w/2), y = floorOn ? Math.min(b.position.y, H() - h/2) : b.position.y;
        if (x !== b.position.x || y !== b.position.y) Body.setPosition(b, {x, y});
      });
    };
    addEventListener('pointermove', onMove, {passive:true});
    document.documentElement.addEventListener('pointerleave', onLeave);
    addEventListener('pointerup', release); addEventListener('pointercancel', release);
    addEventListener('resize', onResize);

    function teardown(){
      cancelAnimationFrame(raf); timers.forEach(clearTimeout);
      removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      removeEventListener('pointerup', release); removeEventListener('pointercancel', release);
      removeEventListener('resize', onResize);
      all.forEach((it, i) => { it.el.removeEventListener('pointerdown', downs[i]); it.el.classList.remove('on', 'drag'); it.el.style.transform = ''; });
      Composite.clear(engine.world, false); Engine.clear(engine);
      world = null; idle();
    }

    let last = performance.now();
    (function tick(now){
      const dt = Math.min(now - last, 32); last = now;
      steer(); magnet(now, dt);
      Engine.update(engine, dt);
      for (const {el, b, w, h} of items){
        el.style.transform = `translate(${b.position.x - w/2}px, ${b.position.y - h/2}px) rotate(${b.angle}rad)`;
      }
      // once the floor is gone, finish when everything has fallen out of view
      if (!floorOn && items.every(({b, h}) => b.position.y - h > H())) return teardown();
      raf = requestAnimationFrame(tick);
    })(last);

    return {
      scatter,
      clear(force){
        if (!floorOn || (kept && !force)) return;
        floorOn = false; release(); handOn(false); scrim.classList.remove('on');
        timers.forEach(clearTimeout);
        items = items.filter(it => it.el.classList.contains('on'));   // tags still waiting to drop never appear
        // switch their collisions off rather than only pulling the floor out: removing a body they rest on makes Matter kick some upwards
        items.forEach(it => { it.b.collisionFilter.mask = 0; Body.setVelocity(it.b, {x:it.b.velocity.x * .5, y:Math.max(it.b.velocity.y, 4)}); });
        buildWalls();
      },
    };
  }
})();
