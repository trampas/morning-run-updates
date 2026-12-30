// ==UserScript==
// @name         Morning Run – Sip Club pickup
// @version      0.6.3
// @updateURL    https://raw.githubusercontent.com/trampas/morning-run-updates/main/morning-run.user.js
// @downloadURL  https://raw.githubusercontent.com/trampas/morning-run-updates/main/morning-run.user.js
// @description  Prepare one regular drink from Recently Ordered for manual review.
// @match        https://www.panerabread.com/en-us/*
// @match        https://www.panerabread.com/content/panerabread_com/en-us/*
// @noframes
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';
  if (!/\/(home|menu|checkout)\.html$/.test(location.pathname)) return;
  // Put the saved phone number in Panera's empty sign-in box. The person still taps Continue.
  function fillPhone() {
    const box = document.querySelector('silo-input#username[data-vv-scope="iw-otp-username-form"]');
    const input = box?.shadowRoot?.querySelector('input');
    if (!input || input.value || input.dataset.filled || !box.checkVisibility()) return;
    let phone;
    try { phone = JSON.parse(localStorage.getItem('morningRun.v2'))?.phone; } catch { return; }
    if (!/^\d{10}$/.test(phone || '')) return;
    input.dataset.filled = '1';
    input.value = phone;
    input.dispatchEvent(new Event('input',{bubbles:true,composed:true}));
    input.dispatchEvent(new Event('change',{bubbles:true,composed:true}));
  }
  // Panera's Sign In first asks the browser for a saved password. Where that request fails, the
  // error also skips Panera's redirect to its phone form and leaves the old password form. Contain
  // the failure so the redirect still runs. Never reads what the request returns or what is typed.
  let store = null, guarded = null, tries = 0;
  const repair = setInterval(() => {
    try {
      if (!store) {
        if (++tries > 120) return clearInterval(repair);
        for (const el of document.querySelectorAll('*'))
          if ((store = el.__vue__?.$root?.$store)) break;
      }
      fillPhone();
      const hook = store?.state.uiState?.beforeOverlayOpen?.['sign-in'];
      if (typeof hook !== 'function' || hook === guarded) return;
      guarded = async overlay => { try { return await hook(overlay); } catch { return true; } };
      store.dispatch('uiState/setBeforeOverlayOpen',{overlayId:'sign-in',resolve:guarded});
    } catch { clearInterval(repair); }
  },500);
  const key = 'morningRun.v2';
  const drinks = ['Cafe Blend Light Roast Coffee', 'Cafe Blend Dark Roast Coffee',
    'Hazelnut Coffee', 'Decaf Coffee', 'Iced Cafe Blend Dark Roast Coffee', 'Iced Unsweet Tea'];
  const defaults = {id:'606027', cafe:'Cary - Kildare Farms Road off Tryon Road', drink:drinks[0]};
  const read = (storage, name = key) => {
    try { return JSON.parse(storage.getItem(name)); } catch { return null; }
  };
  const launcher = location.pathname.endsWith('/home.html') &&
    new URLSearchParams(location.search).has('morning-run');
  let run = read(sessionStorage);
  if (run && Date.now() >= run.until) {
    sessionStorage.removeItem(key);
    run = null;
  }
  if (!launcher && !run) return;
  const saved = read(localStorage);
  let prefs = saved || defaults;
  // Earlier versions shipped this café with a spelling that Panera does not use.
  if (prefs.id === defaults.id && /Kildaire/.test(prefs.cafe)) prefs.cafe = defaults.cafe;
  const norm = s => s.replace(/[·–—]/g,'-').replace(/\s+/g,' ').trim();
  // Canonicalize formatting only. Never round prices or fuzzy-match a café or drink.
  const canonical = s => norm(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/\bPick[ -]?Up\b/gi,'Pick-Up').replace(/\bIn[ -]Cafe\b/gi,'In-Cafe')
    .replace(/\bRapid Pick-Up\b/gi,'Rapid Pick-Up').replace(/\basap\b/gi,'ASAP')
    .replace(/\$\s+(?=\d)/g,'$');
  const text = el => canonical(el.innerText || '');
  // Accessible labels are useful for icon buttons. Visible prices always take priority.
  const label = el => text(el) || canonical(el.getAttribute('aria-label') || '');
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;top:0;left:0;z-index:2147483647;width:100%;pointer-events:none';
  const ui = host.attachShadow({mode:'closed'});
  ui.innerHTML = `
    <style>
    *{box-sizing:border-box}
    [hidden]{display:none!important}
    section{font:16px/1.45 system-ui,sans-serif;color:#153f35;pointer-events:auto}
    #screen{background:#faf7ef;height:100dvh;overflow:auto;overscroll-behavior:contain;
      display:flex;padding:24px 20px}
    article{margin:auto;width:min(100%,390px)}
    h1{font:bold 36px/1.1 Georgia,serif;letter-spacing:-1px;margin:12px 0}
    small{font-weight:800;letter-spacing:2px;text-transform:uppercase;color:#804119}
    p{margin:14px 0;font-size:15px}
    .cup{display:block;width:92px;margin-bottom:26px}
    button,input,select{font:inherit;display:block;width:100%;border-radius:12px;
      padding:13px;border:1px solid #9cab9f;color:inherit;background:white}
    button{cursor:pointer;background:#143f35;color:white;border:none;font-weight:700}
    #order{font-size:19px;padding:18px;margin-top:28px}
    .link{background:none;color:inherit;text-decoration:underline;text-underline-offset:4px}
    label{display:block;font-weight:600;font-size:14px;margin-bottom:12px}
    input,select{margin-top:4px;font:16px system-ui}
    #progress{display:flex;align-items:center;justify-content:space-between;gap:10px;
      margin:6px auto;padding:8px 12px;background:#143f35;color:white;max-width:430px;
      border-radius:12px;font-size:14px;pointer-events:none}
    #working{background:#faf7ef;height:100dvh;display:flex;padding:24px 20px;text-align:center}
    #working .cup{margin:0 auto 26px;animation:pulse 1.6s ease-in-out infinite}
    @keyframes pulse{50%{opacity:.55}}
    @media (prefers-reduced-motion:reduce){#working .cup{animation:none}}
    #find{margin-bottom:8px}
    #cafes button{background:white;color:inherit;border:1px solid #9cab9f;text-align:left;margin-bottom:8px;font-weight:600}
    #stop{background:#ffbd73;color:#143f35;width:auto;pointer-events:auto}
    </style>
    <section id="screen" hidden><article>
    <svg class="cup" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="50" fill="#ffb05d"/>
      <g stroke="#143f35" stroke-width="4" stroke-linecap="round" fill="#fffaf0">
        <path d="M65 43h9c16 0 12 20-8 20M23 42h45v11q0 21-22 21T23 53Z"/>
        <path fill="none" d="M22 76h52M39 33c-6-7 6-8 0-15M53 33c-6-7 6-8 0-15"/>
      </g>
    </svg>
    <small>Morning Run</small>
    <div id="daily"><h1></h1><p id="location"></p><p>Regular · In-café pickup · ASAP</p>
    <button id="order">Place coffee order</button>
    <p>Review and confirm on Panera. Check for a $0.00 total.</p>
    <button class="link" id="edit">Change settings</button></div>
    <form><h1>Set up your usual</h1>
    <label>Find your café by ZIP code or café number
      <input id="where" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="27518"></label>
    <button type="button" id="find">Find café</button>
    <div id="cafes"></div><p id="found" role="status"></p>
    <label>Café number<input id="number" required pattern="[0-9]{4,8}" inputmode="numeric"></label>
    <label>Pickup name<input id="name" required minlength="5" maxlength="120"></label>
    <label>Your Panera phone number (optional)
      <input id="phone" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="919-555-0123"></label>
    <p>Saved only on this device, to fill in Panera's sign-in for you.</p>
    <label>Regular drink<select required></select></label>
    <p id="problem" role="alert" style="color:#9a2c12;font-weight:600"></p>
    <button>Save my usual</button>
    <button type="button" class="link" id="back">Cancel</button>
    <details style="margin-top:18px"><summary>Teach Mode &amp; repairs</summary>
    <p id="lesson"></p>
    <p>Start with an empty bag. Order your saved drink manually up to the $0 review page. Supported steps are saved there automatically. Stop cancels the lesson.</p>
    <button type="button" id="teach">Start Teach Mode</button>
    <button type="button" class="link" id="reset">Forget lesson</button>
    <button class="link" type="button" id="forget">Forget learned food offers</button></details></form>
    </article></section>
    <section id="working" hidden><article>
    <h1>Getting your coffee</h1><p id="doing" role="status"></p>
    <p>You will confirm the order at the end.</p>
    <button class="link" id="cancel">Cancel</button></article></section>
    <section id="progress" hidden><output role="status"></output><button id="stop">Stop</button></section>`;
  document.body.append(host);
  const $ = selector => ui.querySelector(selector);
  const id = $('#number'), cafe = $('#name'), phone = $('#phone');
  const drink = $('select');
  const status = $('output');
  for (const name of drinks) drink.add(new Option(name,name));
  // Look cafés up with the page's own functions, so a mistyped number is caught before saving.
  // Returns null for no such café and undefined when Panera cannot be asked.
  let checked = prefs.id;
  const slow = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')),9000))]);
  const tidy = c => {
    const number = String(c?.cafeId ?? c?.id ?? ''), name = norm(String(c?.cafeName || c?.name || ''));
    return /^\d{4,8}$/.test(number) && name ? {id:number,cafe:name} : null;
  };
  async function lookup(value, zip = false) {
    if (!store) return undefined;
    try {
      if (zip) {
        const flow = store.state.subscriptionsV2.subscriptionFlow;
        flow.subscriptionCafe = {};
        await slow(store.dispatch('subscriptionsV2/searchCafeByZip',value));
        return tidy(store.state.subscriptionsV2.subscriptionFlow.subscriptionCafe);
      }
      await slow(store.dispatch('subscriptions/gifting/cafeSearch/load',{cafeId:value}));
      const list = store.getters['subscriptions/gifting/cafeSearch/sync']?.data?.cafeList;
      return Array.isArray(list) ? tidy(list.find(c => String(c.cafeId) === value)) : undefined;
    } catch { return undefined; }
  }
  function offerCafe(c) {
    if ([...$('#cafes').children].some(b => b.dataset.id === c.id)) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.id = c.id;
    b.textContent = c.cafe+' · #'+c.id;
    b.onclick = () => {
      id.value = checked = c.id;
      cafe.value = c.cafe;
      $('#problem').textContent = '';
      $('#found').textContent = 'Selected '+c.cafe+'. Save below to keep it.';
    };
    $('#cafes').append(b);
  }
  async function recents() {
    try {
      if (!store?.getters['user/loggedIn']) return;
      await slow(store.dispatch('user/fetchRecentCafes'));
      const list = store.state.user.recentCafes;
      for (const c of (Array.isArray(list) ? list : []).slice(0,5).map(tidy)) if (c) offerCafe(c);
      if ($('#cafes').children.length) $('#found').textContent = 'Your recent cafés. Tap one to use it.';
    } catch {}
  }
  $('#find').onclick = async () => {
    const value = $('#where').value.replace(/\D/g,'');
    if (value.length < 4) { $('#found').textContent = 'Enter a 5-digit ZIP code or a café number.'; return; }
    $('#found').textContent = 'Looking…';
    $('#find').disabled = true;
    const c = await lookup(value,value.length === 5);
    $('#find').disabled = false;
    if (c) offerCafe(c);
    $('#found').textContent = c ? (value.length === 5 ? 'Nearest café: ' : 'Found: ')+c.cafe+'. Tap it to use it.'
      : c === null ? 'No café found for '+value+'. Check the number.' : 'Could not reach Panera. Try again in a moment.';
  };
  $('#where').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#find').click(); } };
  $('#back').onclick = () => show(false);
  function show(edit) {
    $('#screen').hidden = false;
    $('#daily').hidden = edit;
    $('form').hidden = !edit;
    id.value = prefs.id;
    cafe.value = prefs.cafe;
    drink.value = prefs.drink;
    phone.value = (prefs.phone || '').replace(/^(\d{3})(\d{3})(\d{4})$/,'$1-$2-$3');
    $('#where').value = '';
    $('#found').textContent = $('#problem').textContent = '';
    $('#cafes').replaceChildren();
    $('#back').hidden = !read(localStorage);
    checked = prefs.id;
    if (edit) recents();
    $('h1').textContent = prefs.drink;
    $('#location').textContent = prefs.cafe+' · #'+prefs.id;
    $('#order').textContent = prefs.drink.includes('Coffee') ? 'Place coffee order' : 'Place drink order';
  }
  $('#edit').onclick = () => show(true);
  function save() {
    prefs = {id:id.value, cafe:norm(cafe.value), drink:drink.value, phone:phone.value.replace(/\D/g,'').replace(/^1(?=\d{10}$)/,'')};
    if (!prefs.phone) delete prefs.phone;
    localStorage.setItem(key,JSON.stringify(prefs));
    updateLessonStatus();
    show(false);
  }
  $('form').onsubmit = e => {
    e.preventDefault();
    $('#problem').textContent = '';
    if (norm(cafe.value).length < 5) return cafe.focus();
    const digits = phone.value.replace(/\D/g,'').replace(/^1(?=\d{10}$)/,'');
    if (digits && digits.length !== 10) {
      $('#problem').textContent = 'That phone number has '+digits.length+' digits. It needs 10.';
      return phone.focus();
    }
    if (id.value === checked || !store) return save();
    $('#problem').textContent = 'Checking the café number…';
    const typed = id.value;
    lookup(typed).then(c => {
      if (id.value !== typed) return;
      if (c === null) { $('#problem').textContent = 'Panera has no café #'+typed+'. Check the number.'; return id.focus(); }
      if (c) cafe.value = c.cafe;
      save();
    });
  };
  $('#working article').prepend($('.cup').cloneNode(true));
  // Hide the site only while the fast path runs by itself. Show it whenever the person has to act.
  function cover(on) {
    $('#working').hidden = !on;
    $('#progress').hidden = on;
  }
  function uncover() {
    if (!run?.quick) return;
    run.quick = false;
    sessionStorage.setItem(key, JSON.stringify(run));
    cover(false);
  }
  function stop(message) {
    cover(false);
    // Preserve only the stage name for an Android report after a failed run.
    if (window.__morningRunLoaded && run) host.dataset.morningLast = run.step;
    run = null;
    sessionStorage.removeItem(key);
    status.textContent = message;
    $('#stop').textContent = 'Hide';
  }
  function phase(step, message) {
    run.step = step;
    run.message = message;
    sessionStorage.setItem(key, JSON.stringify(run));
    $('#screen').hidden = true;
    cover(!!run.quick);
    status.textContent = message;
    $('#doing').textContent = message;
  }
  $('#cancel').onclick = () => { if (run) stop('Stopped. Check your bag before restarting.'); };
  $('#stop').onclick = () => {
    if (run) stop('Stopped. Check your bag before restarting.');
    else host.remove();
  };
  $('#order').onclick = () => {
    if (run || !drinks.includes(prefs.drink) || !/^\d{4,8}$/.test(prefs.id)) return;
    run = {id:prefs.id, cafe:prefs.cafe, drink:prefs.drink, until:Date.now()+120000, quick:true};
    phase('begin','Connecting to Panera…');
  };
  if (run) phase(run.step,run.message);
  else show(!saved || new URLSearchParams(location.search).has('edit'));

  // The one test for "a person can see this", used for every control and dialog. Sites keep
  // closed drawers, banners and modals mounted but parked off-screen or collapsed, and CSS
  // visibility alone still reports those. Content below the fold counts, since it scrolls into view.
  const visible = el => {
    if (!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})
        || el.closest('[inert],[aria-hidden="true"]')) return false;
    const r = el.getBoundingClientRect();
    const height = document.documentElement.scrollHeight;
    if (!(r.width >= 2 && r.height >= 2 && r.right > 0 && r.left < innerWidth
      && r.bottom > -scrollY && r.top < height - scrollY)) return false;
    // A collapsed or clipping parent hides content whose own box looks fine. Scrollable
    // parents are skipped because scrolling can reveal what they clip.
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (!/hidden|clip/.test(getComputedStyle(p).overflow)) continue;
      const c = p.getBoundingClientRect();
      if (Math.min(r.right,c.right) - Math.max(r.left,c.left) < 2 ||
          Math.min(r.bottom,c.bottom) - Math.max(r.top,c.top) < 2) return false;
    }
    return true;
  };
  const controls = 'button,a,[role="button"],[role="radio"],label';
  const only = list => list.length === 1 ? list[0] : null;
  // Only save alternate wording for actions whose context the normal flow verifies.
  // Re-check the vocabulary on replay because site storage is not trusted.
  const alternatives = {
    setup: /^(?:start (?:a )?(?:rapid )?pick-up|pick-up now|pick-up|order for pick-up)$/i,
    cafe: /^(?:choose|select|order here|(?:choose|select|order from) this cafe)$/i,
    pickup: /^(?:in-cafe|pick up inside|pick-up inside|inside the cafe)$/i,
    menu: /^(?:next|view menu|see menu|start ordering|confirm pick-up|continue to menu)$/i,
    browse: /^(?:(?:view|show|see|open) )?(?:my )?(?:recent orders|recents & favorites|favorites|coffee & beverages|beverages|coffee|hot coffee|order again)$/i,
    bag: /^(?:quick add|add (?:drink|item|one|this drink)(?: to (?:bag|cart|order))?|put in (?:bag|cart))$/i,
    cart: /^(?:view |open )?(?:my )?(?:bag|cart)(?: \(?1\)?(?: item)?)?$/i,
    review: /^(?:review order|go to checkout|continue to checkout|review bag)\s*\$0\.00$/i
  };
  const lessonKey = key+'.lesson1';
  let lesson = read(localStorage, lessonKey);
  const sameUsual = (a,b) => a && a.id === b.id && a.cafe === b.cafe && a.drink === b.drink;
  function learned(step, value) {
    if (!alternatives[step]?.test(value)) return false;
    if (run.teaching) return true;
    return sameUsual(lesson,run) && Array.isArray(lesson.steps) &&
      lesson.steps.some(item => item?.step === step && item.wording === value);
  }
  $('#reset').hidden = !lesson;
  $('#reset').onclick = () => {
    localStorage.removeItem(lessonKey);
    lesson = null;
    $('#reset').hidden = true;
    $('#lesson').textContent = 'Lesson cleared.';
  };
  function updateLessonStatus() {
    $('#lesson').textContent = sameUsual(lesson,prefs) && Array.isArray(lesson.steps)
      ? 'Saved lesson · '+lesson.steps.length+' steps' : 'No lesson for this drink and café.';
  }
  updateLessonStatus();
  $('#teach').onclick = () => {
    if (run) return;
    if (id.value !== prefs.id || cafe.value !== prefs.cafe || drink.value !== prefs.drink || !read(localStorage)) {
      $('#lesson').textContent = 'Save your usual first, then reopen settings.';
      return;
    }
    run = {id:prefs.id, cafe:prefs.cafe, drink:prefs.drink, until:Date.now()+600000, teaching:true, steps:[]};
    phase('begin','Teach Mode · Make your usual pickup manually through the $0.00 review screen.');
  };
  function finishLesson() {
    const steps = run.steps;
    if (!steps.some(s=>s.step === 'bag') || steps.at(-1)?.step !== 'review')
      return stop('Lesson incomplete. Nothing saved.');
    for (const choice of run.offerChoices || []) offers.add(choice);
    localStorage.setItem(offerKey,[...offers].join('|'));
    const {id,cafe,drink} = run;
    localStorage.setItem(lessonKey,JSON.stringify({id,cafe,drink,steps}));
    stop('Lesson saved · '+steps.length+' steps. Review the order yourself.');
  }
  // Inspect trusted clicks synchronously, before Panera swaps out the current page.
  // Never capture field values, arbitrary labels, coordinates or form submissions.
  let teachingTarget = null;
  document.addEventListener('click', event => {
    if (!run?.teaching || !event.isTrusted || event.target === host ||
        run.step === 'review' || location.pathname.endsWith('/checkout.html')) return;
    const target = event.target.closest(controls);
    if (!target || target.closest('input,textarea,select,[contenteditable]')) return;
    teachingTarget = target;
    try { tick(); } finally { teachingTarget = null; }
  },true);
  // Remember a small vocabulary of promotional choices, never page text or selectors.
  const offerKey = key + '.offers';
  const offers = new Set((localStorage.getItem(offerKey) || '').split('|').filter(Boolean));
  $('#forget').hidden = offers.size === 0;
  if (offers.size) $('details').open = true;
  $('#forget').onclick = () => {
    offers.clear();
    localStorage.removeItem(offerKey);
    $('#forget').hidden = true;
  };
  const menuPage = () => location.pathname.endsWith('/menu.html');
  const declineLabel = /^(?:no,? thanks|no,? thank you|skip offer|not now)$/i;
  const foodLabel = /^(?:build your meal|add a pastry|add a bagel|add a side|view breakfast deals|make it a meal)$/i;
  // App-install and cookie bars are marked as dialogs but sit along one edge and block nothing.
  function bar(el) {
    if (el.matches('#smart-banner,.cc-window')) return true;
    if (el.matches('dialog,[aria-modal=true],[role=alertdialog]') || getComputedStyle(el).position !== 'fixed') return false;
    const r = el.getBoundingClientRect();
    return r.height < innerHeight/4 && (r.top <= 1 || r.bottom >= innerHeight-1);
  }
  const dialogs = () => [...document.querySelectorAll('dialog[open],[role=dialog],[aria-modal=true],[role=alertdialog]')]
    .filter(el => visible(el) && !bar(el));
  function offer(dialog) {
    if (!menuPage() || !run || !['begin','setup','cafe','pickup','menu'].includes(run.step)
        || dialog.querySelector('form,input,textarea,select,[contenteditable]')
        || /sign in|payment|checkout|order|reward|account|sip club|allerg|consent|donat|\btip\b/i.test(text(dialog))) return;
    const actions = [...dialog.querySelectorAll(controls)].filter(visible);
    const food = only(actions.filter(b => foodLabel.test(label(b))));
    const decline = only(actions.filter(b => declineLabel.test(label(b))));
    if (!food || !decline || decline.form || decline.closest('a[href],form')
        || actions.some(b => b !== food && b !== decline && !/^(close|×)$/i.test(label(b)))) return;
    return {decline, signature: (label(food)+'/'+label(decline)).toLowerCase()};
  }
  document.addEventListener('click', event => {
    if (!event.isTrusted || !run || run.teaching || !menuPage()) return;
    const dialog = only(dialogs());
    const match = dialog && offer(dialog);
    if (!match || !match.decline.contains(event.target)) return;
    // A slow-closing dialog must not get a second click in the same run.
    run.declined = match.signature;
    sessionStorage.setItem(key,JSON.stringify(run));
    offers.add(match.signature);
    localStorage.setItem(offerKey,[...offers].join('|'));
    status.textContent = 'Offer preference saved on this device.';
  },true);
  function freePrice(card) {
    // Discard visibly crossed-out prices. Any second active price is ambiguous.
    const copy = card.cloneNode(true);
    const nodes = [...copy.querySelectorAll('*')];
    [...card.querySelectorAll('*')].forEach((el,i) => {
      if (el.matches('s,del') || getComputedStyle(el).textDecorationLine.includes('line-through')
          || !visible(el)) nodes[i].remove();
    });
    const prices = canonical(copy.textContent).match(/\$[\d,.]+/g) || [];
    return only(prices) === '$0.00';
  }
  function near(el, test, limit = 500) {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = text(p);
      if (s.length > limit) return false;
      if (test(s,p)) return true;
    }
    return false;
  }
  // Advance before clicking so a reload or slow response never repeats Add.
  function go(el, step, message) {
    if (!el || el.matches(':disabled,[aria-disabled=true]')) return;
    if (run.teaching) {
      if (!teachingTarget || teachingTarget !== el || step === run.step) return;
      if (run.steps.some(item => item.step === step)) return stop('Repeated step. Lesson discarded.');
      const value = label(el);
      const action = {step};
      if (alternatives[step]?.test(value)) action.wording = value;
      run.steps.push(action);
      phase(step,'Teach Mode · '+run.steps.length+' steps learned. Continue manually.');
      return;
    }
    el.scrollIntoView({block:'center'});
    const r = el.getBoundingClientRect();
    if (!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) return;
    phase(step,message);
    el.click();
  }
  // Fast path: start a bag with the page's own order functions, add the one drink from its menu,
  // then open checkout. Never submits. The person taps Place Order themselves.
  let fast = 'idle', waits = 0;
  const get = name => store.getters[name];
  const pause = ms => new Promise(done => setTimeout(done,ms));
  const within = (promise, ms) => Promise.race([promise,
    pause(ms).then(() => { throw new Error('timeout'); })]);
  // The menu lists some coffees both with and without the word Coffee. Nothing else is fuzzy.
  const plain = s => canonical(String(s || '').replace(/[®™]/g,'')).toLowerCase().replace(/ coffee$/,'');
  const usual = item => item && Number(item.quantity) === 1 && !item.childItems?.length &&
    item.portion === 'Regular' && plain(item.name) === plain(run.drink);
  // Match the café by number. Its displayed name can be spelled differently from the saved one.
  const readyBag = () => get('cart/items')?.length === 1 && usual(get('cart/items')[0]) &&
    String(get('cart/cafe')?.id) === run.id && get('cart/cartSummary')?.priority === 'ASAP' &&
    get('cart/cartSummary')?.destination === 'RPU';
  function menuItem() {
    for (const p of Object.values(get('menu/placards') || {})) {
      if (p?.productType !== 'BEVERAGE' || plain(p.name) !== plain(run.drink)) continue;
      const size = (p.actionPalette || []).flatMap(a => a.options || []).find(o => o.name === 'Regular');
      if (size) return {itemId:size.itemId, name:p.name, quantity:1, type:'PRODUCT', portion:'Regular',
        price:size.price, amount:size.price, calories:size.calories || 0, renderSource:{parentPlacardId:+p.plcId},
        msgKitchen:'', msgPackagedFor:'', msgPreparedFor:''};
    }
  }
  function checkout() {
    const mine = run;
    phase('review','Opening checkout…');
    // Give the page a moment to save its bag before leaving.
    setTimeout(() => { if (run === mine) location.assign('/en-us/app/checkout.html'); },700);
  }
  async function build() {
    const mine = run;
    fast = 'busy';
    run.quick = true;
    try {
      if (get('cart/items')?.length) {
        if (readyBag()) return checkout();
        return stop('Your bag already has something else in it. Empty it, then try again.');
      }
      // Save the step first so a reload can never add twice.
      phase('fast','Starting your order at café #'+run.id+'…');
      if (get('cart/hasCart')) await store.dispatch('cart/reset');
      // Panera rejects a new bag that carries blank contact details, so leave incomplete ones out
      // of that one request, as the page's own order setup does. Checkout fills in the real ones.
      const who = get('cart/customer');
      const omitted = Object.create({toJSON:() => undefined});
      const blank = !who?.firstName || !who.lastName || !who.email || !who.phone;
      if (blank) store.state.cart.customer = omitted;
      try {
        await within(store.dispatch('cart/skipOrderSetupByRecentOrder',
          {cafes:[{id:+run.id}],summary:{destination:'RPU'}}),25000);
      } finally { if (blank) store.state.cart.customer = who; }
      if (run !== mine) return;
      if (!get('cart/hasCart')) return stop('Panera could not start an ASAP order at café #'+run.id+'. It may be closed.');
      let item;
      for (let i = 0; i < 20 && !(item = menuItem()); i++) await pause(500);
      if (run !== mine) return;
      if (!item) return stop(run.drink+' is not on the menu at this café right now.');
      phase('fast','Adding your '+run.drink+'…');
      await within(store.dispatch('cart/addItems',[item]),25000);
      if (run !== mine) return;
      if (!get('cart/items')?.length) return stop('Panera would not add the '+run.drink+'. It may be unavailable right now.');
      if (!readyBag()) return stop('The bag does not match your usual. Check it on Panera.');
      await store.dispatch('orderStage/setInProgress');
      checkout();
    } catch (error) {
      if (run === mine) stop('Panera did not finish the order ('+String(error?.message || error).slice(0,60)+'). Check your bag.');
    }
  }
  function tick() {
    if (!run || document.hidden || fast === 'busy') return;
    if (run.step === 'fast') return stop('The order was interrupted. Check your bag before trying again.');
    if (!run.teaching && fast === 'idle' && ['begin','setup'].includes(run.step) &&
        location.pathname.endsWith('/home.html')) {
      if (store?.getters['user/loggedIn']) { build(); return; }
      if (!store && ++waits <= 3) return;
    }
    // Checkout after the fast path: trust the page's own bag and total, not its wording.
    if (!run.teaching && run.step === 'review' && location.pathname.endsWith('/checkout.html')) {
      if (!store && ++waits <= 3) return;
      if (store && !get('cart/items')?.length && run.quick && ++waits <= 24) return;
      if (store && get('cart/items')?.length) {
        const place = only([...document.querySelectorAll(controls)].filter(b => visible(b) && /^Place Order\b/i.test(label(b))));
        if (!place) {
          if (Date.now() >= run.until) stop('Checkout did not finish loading.');
          // Panera is asking for something, or is slow. Let the person see the page.
          else if (dialogs().length || ++waits > 24) uncover();
          return;
        }
        const price = label(place).match(/\$\s*([\d,.]+)/)?.[1];
        if (!readyBag()) stop('The bag does not match your usual. Check it before ordering.');
        else if (price !== '0.00' || Number(get('cart/totalPrice')) !== 0)
          stop('Your drink is in the bag, but the total is $'+(price || '?')+', not $0.00. Check Sip Club before ordering.');
        else stop('Ready · $0.00. Check it, then tap Place Order.');
        place.scrollIntoView({block:'center'});
        return;
      }
    }
    // Everything below needs the page itself: sign-in, or its visible buttons.
    uncover();
    if (Date.now() >= run.until) return stop('Timed out at '+run.step+'. '+status.textContent);
    if (run.teaching && location.pathname.endsWith('/checkout.html') && run.step !== 'review')
      return stop('Could not verify the full lesson. Nothing saved.');
    if (run.teaching && run.step !== 'review' && !teachingTarget) return;
    const cafeName = canonical(run.cafe);
    const drinkName = canonical(run.drink);
    const body = text(document.body);
    if (read(sessionStorage)?.step !== run.step) return stop('Stopped. Review your bag.');
    const buttons = [...document.querySelectorAll(controls)].filter(visible);
    const find = (regex, step) => buttons.filter(b =>
      regex.test(label(b)) || (step && learned(step,label(b))));
    const one = (regex, step) => only(find(regex,step));
    const atCafe = body.includes('In-Cafe, Rapid Pick-Up - '+cafeName+' - ASAP');
    if (location.pathname.endsWith('/checkout.html') || /Secure Checkout/i.test(body) || find(/^Place Order\b/i).length) {
      const place = one(/^Place Order\s*\$\s*0\.00$/i);
      if (place && run.step === 'review' && atCafe && body.includes('Sip Club Savings')
          && body.includes('No additional payment is needed')) {
        if (run.teaching) return finishLesson();
        stop('Sip Club · $0.00. Review pickup and place the order yourself.');
        place.scrollIntoView({block:'center'});
      } else if (one(/^Place Order/i)) stop('Check the total, reward and pickup manually.');
      return;
    }
    if (/Sign In to Your Account/i.test(body)) {
      status.textContent = 'Sign in on Panera to continue.';
      return;
    }
    if (run.step === 'review') return;
    const open = dialogs();
    const popup = only(open);
    const match = popup && offer(popup);
    if (match) {
      if (run.teaching) {
        if (teachingTarget === match.decline) {
          run.offerChoices = [...new Set([...(run.offerChoices || []),match.signature])].slice(-10);
          phase(run.step,'Teach Mode · Food offer noted. Continue manually.');
        }
        return;
      }
      const familiar = /mix & match \+ \$1 drink/i.test(text(popup)) &&
        match.signature === 'build your meal/no thanks';
      if (!familiar && !offers.has(match.signature)) {
        status.textContent = 'Decline this food offer to remember that choice on this device.';
        return;
      }
      if (run.declined !== match.signature) {
        run.declined = match.signature;
        go(match.decline,run.step,run.message);
      }
      return;
    }
    const unknown = open.find(el => !/Find a cafe near you|Confirm pick-up method|My Rewards & Offers/i.test(text(el)));
    if (unknown) {
      const words = text(unknown).replace(/\s+/g,' ').trim().slice(0,40);
      status.textContent = 'Unknown dialog' + (words ? ' (\u201c' + words + '\u2026\u201d)' : '') + '. Review it manually to continue.';
      return;
    }
    // Some versions use a plain container for the original promotion.
    if (!run.teaching && !open.length && menuPage() && /Mix & Match \+ \$1 Drink/i.test(body) && /Build Your Meal/i.test(body)) {
      const decline = one(/^No Thanks$/i);
      if (decline && !run.declined && near(decline,s=>/Mix & Match \+ \$1 Drink/i.test(s) && /Build Your Meal/i.test(s))) {
        run.declined = true;
        go(decline,run.step,run.message);
      }
      return;
    }
    if (/My Rewards & Offers/i.test(body) && /Order Details/i.test(body)) {
      if (!['bag','cart'].includes(run.step)) return stop('Review your existing bag.');
      const next = one(/^Continue\s*\$\s*0\.00$/i,'review');
      if (!next) {
        if (one(/^(?:Continue|Review order|Go to checkout|Continue to checkout|Review bag)\s*\$/i)) stop('Total is not zero. Check the reward manually.');
        return;
      }
      const cart = body.slice(body.search(/My Rewards & Offers/i));
      if (!/Sip Club™? Beverage\s+Applied\b/.test(cart) ||
          (!atCafe || !cart.includes('In-Cafe, Rapid Pick-Up ASAP - '+cafeName+' ')) ||
          !cart.includes('My Order (1)') || !cart.includes('FREE FOR SUBSCRIBERS') ||
          !cart.toLowerCase().includes(drinkName.toLowerCase()+' regular') || !/Qty\s*1\b/.test(cart))
        return stop('Check the drink, reward and pickup in your bag.');
      return go(next,'review','Waiting for the final total…');
    }
    const bag = n => only(buttons.filter(b => (text(b) === n || (n === '1' && learned('cart',label(b)))) &&
      (b.closest('header,nav,[role=banner]') || /cart|bag|my order/i.test(b.ariaLabel || ''))));
    if (run.step === 'bag') return go(bag('1'),'cart','Checking the Sip Club reward…');
    if (run.step === 'cart') return;
    const cafeNumber = new RegExp('Cafe\\s*#\\s*'+run.id+'\\b','i');
    if (/Confirm pick-up method/i.test(body)) {
      if (!cafeNumber.test(body) || !body.includes(cafeName)) return stop('Check the café manually.');
      if (run.step === 'menu') return;
      const pickup = one(/^In-Cafe Pick-Up\b/,'pickup');
      if (!pickup) return;
      const selected = pickup.matches('[aria-checked=true],[aria-pressed=true],[aria-selected=true]')
        || pickup.querySelector('input:checked') || pickup.control?.checked;
      if (!selected && run.step !== 'pickup')
        return go(pickup,'pickup','Selecting in-café pickup…');
      if (!selected) {status.textContent = 'Confirm In-Cafe, Today and ASAP, then click Continue.'; return;}
      const next = one(/^Continue$/,'menu');
      if (next && near(next,s=>/\bToday\b.*\bASAP\b/.test(s),1000))
        go(next,'menu','Waiting for Recently Ordered…');
      return;
    }
    if (/Find a cafe near you/i.test(body) && body.includes('Rapid Pick-Up')) {
      if (!['begin','setup'].includes(run.step)) return;
      const order = only(find(/^Order$/,'cafe').filter(b=>near(b,s=>cafeNumber.test(s) && (s.match(/Cafe\s*#/gi)||[]).length===1,300)));
      if (!order) {status.textContent = 'Select café #'+run.id+' for Rapid Pick-Up.'; return;}
      return go(order,'cafe','Checking café and pickup…');
    }
    // A learned route can include several intermediate menu tabs. Never follow
    // links off this page or click through a dialog. Skip tabs if the drink is ready.
    if (menuPage() && atCafe && bag('0') && !open.length) {
      const tabs = buttons.filter(b => alternatives.browse.test(label(b)) &&
        !b.closest('form,a[href]') && !b.matches('[aria-selected=true],[aria-pressed=true]'));
      if (run.teaching && tabs.includes(teachingTarget)) {
        const wording = label(teachingTarget);
        if (run.steps.filter(s=>s.step === 'browse').length >= 5 ||
            tabs.filter(b=>label(b) === wording).length !== 1)
          return stop('Ambiguous menu path. Lesson discarded.');
        run.steps.push({step:'browse',wording});
        phase(run.step,'Teach Mode · Menu tab learned. Continue manually.');
        return;
      }
      if (!run.teaching && sameUsual(lesson,run) && Array.isArray(lesson.steps) &&
          !body.toLowerCase().includes(drinkName.toLowerCase()+' regular')) {
        const route = lesson.steps.filter(s=>s?.step === 'browse').slice(0,5);
        const next = route[run.index || 0];
        const tab = next && only(tabs.filter(b=>label(b) === next.wording));
        if (tab) {
          run.index = (run.index || 0)+1;
          return go(tab,'menu','Following your saved menu choices…');
        }
      }
    }
    const browsed = run.teaching ? run.steps.some(s=>s.step === 'browse') : run.index > 0;
    if (menuPage() && (browsed || /Recently Ordered|Recent Orders|Order Again/i.test(body))) {
      if (!atCafe) {status.textContent = 'Cannot verify the saved café and ASAP pickup. Check location.'; return;}
      if (!bag('0')) {status.textContent = 'Waiting for an empty bag. Check your cart.'; return;}
      const addLabel = /^\+?\s*Add(?: to (?:bag|cart|order))?$/i;
      const add = only(find(addLabel,'bag').filter(b=>near(b,(s,p)=>
        s.toLowerCase().startsWith(drinkName.toLowerCase()+' regular ') && /\$0\.00\b/.test(s)
        && freePrice(p)
        && [...p.querySelectorAll(controls)].filter(el => addLabel.test(label(el)) || learned('bag',label(el))).length === 1,240)));
      if (!add) {status.textContent = 'Waiting for one matching regular drink priced at $0.00.'; return;}
      return go(add,'bag','Added once. Waiting for the bag…');
    }
    if (menuPage()) {status.textContent = 'Cannot find recent drinks. Check the menu manually.'; return;}
    if (run.step === 'begin' && location.pathname.endsWith('/home.html') && !/Find a cafe near you/i.test(body))
      go(one(/^Rapid Pick-Up$/i,'setup'),'setup','Sign in if needed, then choose pickup.');
  }
  setInterval(tick,500);
})();
