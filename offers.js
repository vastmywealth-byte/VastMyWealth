/* offers.js — shared by instant.html (Instant Loans) and cards.html (Credit Cards)
   Needs: config.js, common.js, style.css.  The page sets  <body data-product="IL"> or "CC". */
(function () {
  'use strict';
  var $ = VMW.$, esc = VMW.esc;
  var PRODUCT = document.body.getAttribute('data-product') === 'CC' ? 'CC' : 'IL';
  var params = new URLSearchParams(location.search);
  var SEGS = { PL: 'Personal loan', BL: 'Business loan', SU: 'Startup loan' };
  var S = { seg: 'PL', leadId: '', offers: [], pre: {}, startP: null, mobile: '', retry: null };
  // Loan Mela: the lender the customer tapped is only a "pick" (shown first); they always see every lender of the type
  // after giving their details once, and can apply to as many as they like.
  var PIN = (params.get('lender') || params.get('first') || '').trim().toLowerCase();
  var LENDER = '';
  var BANK = (params.get('bank') || '').trim();       // Loan Mela: the bank tapped opens first; "all banks" stays one tap away

  function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function ssGet(k) { try { return sessionStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }

  /* ----- partner (ref) : link wins over the one saved earlier ----- */
  var REF_LINK = (params.get('ref') || '').trim();
  if (REF_LINK && REF_LINK !== lsGet('vmw_partner_ref')) { lsSet('vmw_partner_pname', ''); lsSet('vmw_partner_pmob', ''); }
  if (REF_LINK) lsSet('vmw_partner_ref', REF_LINK);
  var REF = REF_LINK || lsGet('vmw_partner_ref');
  var PNAME = lsGet('vmw_partner_pname'), PMOB = lsGet('vmw_partner_pmob');

  function renderAdvisor() {
    var box = $('advisorBar');
    if (!box || !(PNAME || PMOB)) return;
    var mob = String(PMOB).replace(/\D/g, '').slice(-10);
    box.innerHTML = '<span class="adv-l">Your advisor</span> <b>' + esc(PNAME || 'Vast My Wealth') + '</b>' +
      (mob.length === 10 ? ' · <a href="tel:+91' + mob + '">+91 ' + mob.slice(0, 5) + ' ' + mob.slice(5) + '</a>' : '');
    box.classList.remove('hidden');
  }
  renderAdvisor();
  if (REF) {
    VMW.get('getRefContact', { ref: REF }, { tries: 1 }).then(function (r) {
      if (!r || !r.success || !r.name) return;
      PNAME = r.name; PMOB = r.mobile || PMOB; lsSet('vmw_partner_pname', PNAME); lsSet('vmw_partner_pmob', PMOB); renderAdvisor();
    }).catch(function () {});
  }

  /* ----- ad source (kept for the whole visit, so it survives apply.html -> here) ----- */
  var ATTR = {};
  try { ATTR = JSON.parse(ssGet('vmw_attr') || '{}') || {}; } catch (e) { ATTR = {}; }
  ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].forEach(function (k) { if (params.get(k)) ATTR[k] = params.get(k); });
  var click = params.get('fbclid') || params.get('gclid') || params.get('click_id') || '';
  if (click) ATTR.click_id = click;
  ssSet('vmw_attr', JSON.stringify(ATTR));

  /* ----- segment (Instant Loans only) ----- */
  var qseg = (params.get('seg') || params.get('loan') || '').toUpperCase();
  if (SEGS[qseg]) S.seg = qseg;
  function paintSeg() {
    var wrap = $('segRow'); if (!wrap) return;
    wrap.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.dataset.seg === S.seg); });
  }
  if ($('segRow')) {
    $('segRow').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-seg]'); if (!b) return;
      S.seg = b.dataset.seg; paintSeg();
    });
    paintSeg();
    if (SEGS[qseg] && params.get('seg')) $('segField').classList.add('hidden');   // the link already chose it
  }

  /* ----- lender list is fetched while the customer types, so it can be shown the moment they tap the button ----- */
  function preKey() { return PRODUCT === 'IL' ? S.seg : 'CC'; }
  function cacheKey(k) { return 'vmw_inst_cache_' + PRODUCT + '_' + k + '_' + LENDER; }
  function lsJson(k) { try { return JSON.parse(lsGet(k) || 'null'); } catch (e) { return null; } }
  var SEG_LIST = ['PL', 'BL', 'SU'];
  // Loan Mela, one lender: show only the loan types that lender offers
  function applyLenderSegs(rows) {
    var have = SEG_LIST.filter(function (g) { return rows.some(function (o) { return o.seg === g; }); });
    if (!have.length || !$('segRow')) return;
    SEG_LIST.forEach(function (g) { S.pre[g] = rows.filter(function (o) { return o.seg === g; }); });
    $('segRow').querySelectorAll('button').forEach(function (b) { b.style.display = have.indexOf(b.dataset.seg) === -1 ? 'none' : ''; });
    if (have.indexOf(S.seg) === -1) S.seg = have[0];
    paintSeg();
    if (have.length === 1) $('segField').classList.add('hidden');
  }
  function prefetch() {
    var key = PRODUCT === 'IL' && LENDER ? 'ALL' : preKey();
    if (S.pre[preKey()]) return;
    // the last list seen on this phone is shown at once; a fresh one replaces it a moment later
    var saved = lsJson(cacheKey(key));
    function take(rows) {
      if (PRODUCT === 'IL' && LENDER) applyLenderSegs(rows); else S.pre[key] = rows;
    }
    if (saved && saved.length) take(saved);
    var q = { product: PRODUCT, seg: PRODUCT === 'IL' ? (LENDER ? 'ALL' : S.seg) : '' };
    if (PRODUCT === 'IL' && LENDER) q.lender = LENDER;
    VMW.get('instantOffers', q, { tries: 2 }).then(function (r) {
      if (r && r.success && r.offers) { take(r.offers); if (r.offers.length) lsSet(cacheKey(key), JSON.stringify(r.offers)); }
    }).catch(function () {});
  }
  prefetch();
  if ($('segRow')) $('segRow').addEventListener('click', prefetch);

  /* ----- form ----- */
  $('f_name').value = lsGet('vmw_c_name'); $('f_mobile').value = lsGet('vmw_c_mobile'); $('f_email').value = lsGet('vmw_c_email');
  VMW.wireDigits($('f_mobile'), 10);

  function bad(id, msg) { var f = $(id).closest('.field'); f.classList.add('invalid'); var e = f.querySelector('.err'); if (e) e.textContent = msg; return false; }
  function clearErr() { document.querySelectorAll('.field.invalid').forEach(function (f) { f.classList.remove('invalid'); }); }

  $('goBtn').addEventListener('click', function () {
    clearErr();
    var name = $('f_name').value.trim().replace(/\s+/g, ' '), mobile = VMW.mobile10($('f_mobile').value), email = $('f_email').value.trim();
    var ok = true;
    if (name.length < 2) ok = bad('f_name', 'Please enter your name.');
    if (!/^[6-9]\d{9}$/.test(mobile)) ok = bad('f_mobile', 'Please enter a valid 10-digit mobile number.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) ok = bad('f_email', 'Please enter a valid email address.');
    if (!$('f_consent').checked) { ok = false; $('consentErr').style.display = 'block'; } else $('consentErr').style.display = 'none';
    if (!ok) return;
    var btn = $('goBtn'), label = btn.textContent; VMW.hideMsg($('formMsg'));
    var payload = { action: 'instantStart', product: PRODUCT, segment: S.seg, name: name, mobile: mobile, email: email,
      partnerCode: REF, consent: true, attr: ATTR };
    if (LENDER && PRODUCT === 'IL') payload.lender = LENDER;
    function startLead() {
      return VMW.post(payload, { timeout: 60000 }).then(function (r) {
        if (r && r.success) { S.leadId = r.leadId; return r; }
        throw new Error((r && r.error) || 'Something went wrong. Please try again.');
      });
    }
    lsSet('vmw_c_name', name); lsSet('vmw_c_mobile', mobile); lsSet('vmw_c_email', email);
    S.mobile = mobile; S.leadId = ''; S.retry = startLead;
    var pre = S.pre[preKey()];
    if (pre) {   // lenders already loaded: show them now, save the lead in the background
      S.offers = pre; S.startP = startLead().catch(function () { return null; });
      showOffers(name); return;
    }
    btn.disabled = true; btn.textContent = 'Please wait…';
    S.startP = startLead();
    S.startP.then(function (r) {
      btn.disabled = false; btn.textContent = label; S.offers = r.offers || []; showOffers(name);
    }).catch(function (err) {
      btn.disabled = false; btn.textContent = label; S.startP = null;
      VMW.showMsg($('formMsg'), (err && err.message) || VMW.errMsg(err), 'error');
    });
  });

  // Came from Loan Mela after "Enter Loan Mela" (?e=1): the details are already given, so go straight to the lenders
  if (params.get('e') === '1') {
    setTimeout(function () {
      var n = lsGet('vmw_c_name'), m = lsGet('vmw_c_mobile'), em = lsGet('vmw_c_email');
      if (n.length > 1 && /^[6-9]\d{9}$/.test(m) && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em) && $('f_consent')) {
        $('f_name').value = n; $('f_mobile').value = m; $('f_email').value = em; $('f_consent').checked = true;
        $('goBtn').click();
      }
    }, 0);
  }

  /* ----- offers ----- */
  // A logo replaces the bank / lender name; if the picture fails to load the name is shown instead.
  window.vmwLogoFail = function (img) {
    var sp = document.createElement('span'); sp.className = img.getAttribute('data-nm') || 'offer-name'; sp.textContent = img.alt;
    if (img.parentNode) img.parentNode.replaceChild(sp, img);
  };
  function logo(o, cls, nameCls) {
    return o.logo ? '<img class="' + cls + '" data-nm="' + (nameCls || 'offer-name') + '" referrerpolicy="no-referrer" src="' + esc(o.logo) + '" alt="' + esc(o.lender) + '" onerror="vmwLogoFail(this)">' : '';
  }
  function txt(t) { t = String(t || '').trim(); return /^(https?:\/\/|www\.|drive\.google)/i.test(t) ? '' : t; }   // never print a web address
  // Card pictures: one fixed landscape box; a portrait picture is turned sideways so every card sits horizontally.
  window.vmwCardFit = function (img) {
    var box = img.parentNode, bw = box.clientWidth, bh = box.clientHeight, w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) return;
    var rot = h > w * 1.08, vw = rot ? h : w, vh = rot ? w : h, k = Math.min(bw / vw, bh / vh), dw = w * k, dh = h * k;
    img.style.width = dw + 'px'; img.style.height = dh + 'px'; img.style.maxWidth = 'none';
    img.style.transform = 'translate(-50%,-50%)' + (rot ? ' rotate(90deg)' : '');
    img.style.opacity = 1;
  };
  function showOffers(name) {
    $('formWrap').classList.add('hidden'); $('offersWrap').classList.remove('hidden'); window.scrollTo(0, 0);
    $('hi').innerHTML = 'Thank you, <span>' + esc(name.split(' ')[0]) + '</span>!';
    var n = S.offers.length;
    if ($('hiSub') && n) $('hiSub').textContent = PRODUCT === 'IL'
      ? n + (n === 1 ? ' lender is' : ' lenders are') + ' ready for you. Choose one and apply on their page.'
      : n + (n === 1 ? ' bank is' : ' banks are') + ' ready for you. Choose a bank to see its cards.';
    if (PRODUCT === 'IL') paintLenders(); else paintBanks();
  }
  function empty() {
    return '<div class="card"><div class="card-title">Offers are being updated</div><p class="card-sub">Our team will contact you shortly with the best option. You can also call us on +91 95945 92020.</p></div>';
  }
  function paintLenders() {
    var box = $('offerList');
    if (!S.offers.length) { box.innerHTML = empty(); return; }
    // the lender tapped on Loan Mela goes first, with a small label; everyone else follows in sheet order
    var order = S.offers.map(function (o, i) { return i; });
    if (PIN) order.sort(function (a, b) {
      var pa = String(S.offers[a].lender).trim().toLowerCase() === PIN ? 0 : 1, pb = String(S.offers[b].lender).trim().toLowerCase() === PIN ? 0 : 1;
      return pa - pb || a - b;
    });
    box.innerHTML = order.map(function (i, k) {
      var o = S.offers[i], pick = PIN && String(o.lender).trim().toLowerCase() === PIN;
      return '<div class="ocard' + (pick ? ' pick' : '') + '" style="--i:' + k + '">' + (pick ? '<div class="ribbon">★ Your pick</div>' : '') +
        '<div class="olog">' + (logo(o, 'offer-logo') || '<div class="offer-name">' + esc(o.lender) + '</div>') + '</div>' +
        (txt(o.note) ? '<div class="onote">' + esc(txt(o.note)) + '</div>' : '') + (txt(o.rate) ? '<div class="orate">' + esc(txt(o.rate)) + '</div>' : '') +
        '<button class="oapply" data-i="' + i + '">Apply now <span class="arr">→</span></button></div>';
    }).join('');
    box.querySelectorAll('button[data-i]').forEach(function (b) {
      b.addEventListener('click', function () { var o = S.offers[+b.dataset.i]; go(o.link, o.lender, ''); });
    });
  }
  function paintBanks() {
    var box = $('offerList');
    if (!S.offers.length) { box.innerHTML = empty(); return; }
    box.innerHTML = '<div class="bank-grid">' + S.offers.map(function (b, i) {
      return '<button class="bank" style="--i:' + i + '" data-b="' + i + '">' + (logo(b, 'bank-logo', 'bank-name') || '<span class="bank-name">' + esc(b.lender) + '</span>') + '<span class="bank-count">' + b.cards.length + (b.cards.length === 1 ? ' card' : ' cards') + '</span></button>';
    }).join('') + '</div>';
    box.querySelectorAll('button[data-b]').forEach(function (b) {
      b.addEventListener('click', function () { openBank(S.offers[+b.dataset.b]); });
    });
    var only = S.offers.length === 1 ? S.offers[0] : null;
    if (BANK) {
      var want = BANK.toLowerCase();
      var hit = S.offers.filter(function (x) { return String(x.lender).trim().toLowerCase() === want; })[0];
      if (hit) only = hit;
    }
    if (only) openBank(only);
  }
  function openBank(bank) {
    $('offerList').classList.add('hidden'); $('cardsWrap').classList.remove('hidden'); window.scrollTo(0, 0);
    $('bankTitle').innerHTML = logo(bank, 'title-logo', 'sec-title-t') || esc(bank.lender);
    $('cardList').innerHTML = bank.cards.map(function (c, i) {
      return '<div class="ocard" style="--i:' + i + '">' + (c.image ? '<div class="cimg"><img referrerpolicy="no-referrer" style="opacity:0" src="' + esc(c.image) + '" alt="' + esc(c.card) + '" onload="vmwCardFit(this)" onerror="this.parentNode.style.display=\'none\'"></div>' : '') +
        '<div class="offer-name">' + esc(c.card) + '</div>' + (txt(c.note) ? '<div class="onote">' + esc(txt(c.note)) + '</div>' : '') +
        '<button class="oapply" data-c="' + i + '">Apply now <span class="arr">→</span></button></div>';
    }).join('');
    $('cardList').querySelectorAll('button[data-c]').forEach(function (b) {
      b.addEventListener('click', function () { var c = bank.cards[+b.dataset.c]; go(c.link, bank.lender, c.card); });
    });
  }
  if ($('backBanks')) $('backBanks').addEventListener('click', function () {
    $('cardsWrap').classList.add('hidden'); $('offerList').classList.remove('hidden'); window.scrollTo(0, 0);
  });

  /* The link opens first (so phones do not block the popup), then the tap is logged. */
  function go(link, lender, card) {
    var w = window.open(link, '_blank', 'noopener');          // open first: the customer never waits for the log
    if (!w) location.href = link;
    try {
      (S.startP || Promise.resolve()).then(function () {
        if (!S.leadId && S.retry) return S.retry().catch(function () {});   // the first save failed: try once more
      }).then(function () {
        return VMW.post({ action: 'instantClick', leadId: S.leadId, mobile: S.mobile, product: PRODUCT, lender: lender, card: card }, { timeout: 15000 });
      }).catch(function () {});
    } catch (e) {}
  }
})();
