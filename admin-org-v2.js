/* ============================================================
   admin-org-v2.js  —  add-on for the admin page (Organisation tab), loaded AFTER admin-org-ranks.js

   HOW TO INSTALL: save next to admin.html and add ONE line just before </body>, after admin-org-ranks.js:
       <script src="admin-org-v2.js"></script>
   Nothing else in admin.html needs editing. This file:
     * replaces the many Organisation buttons by four groups: People, Money, Ranks, Reports
     * People: an expandable team tree with search, "Add below" on every row that can recruit, and a ⋯ menu
       (Edit, Reset PIN, Unlock, Reset counters, Deactivate, Reactivate); move requests sit in the same group
     * Money: a month-end checklist (payouts, discrepancies, close month, statements, mark paid) with live counts
     * a short "add team member" form: name, mobile, e-mail (reporting person and zone are filled in);
       PAN, GST, alias, linked code, notes, territory and starting rank are folded under "More details / special placement"
     * removes the old commission-share (%) panel for good
   It re-uses the page's own helpers ($, esc, escA, orgCall, orgInr, fmtDate, withBusy, showToast, ORG, orgShow, orgLoadSeats ...)
   and the handlers from admin-org-ranks.js (data-oedit, data-oreset, data-ounlock, data-ocounter, data-odeact, data-orea).
   ============================================================ */
(function () {
  if (typeof orgShow !== 'function' || !document.getElementById('tabOrg') || !document.getElementById('orgSeatList')) return;
  var tab = $('tabOrg');

  var GROUPS = [
    { id: 'people', label: 'People', subs: [['orgSeats', 'Team tree'], ['orgAppr', 'Move requests']] },
    { id: 'money', label: 'Money', subs: [['orgCheck', 'Month-end checklist'], ['orgComm', 'Record commission'], ['orgStmt', 'Statements'], ['orgAwait', 'Payout awaited'], ['orgDisc', 'Discrepancies']] },
    { id: 'ranks', label: 'Ranks', subs: [['orgRank', 'Rules & close month']] },
    { id: 'reports', label: 'Reports', subs: [['orgMis', 'MIS'], ['orgLog', 'Sign-ups & action log']] }
  ];
  var T = { open: {}, q: '', menu: '', group: 'people', loadedRules: false };

  /* ---------- styles ---------- */
  var st = document.createElement('style');
  st.textContent =
    '.v2-groups{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}.v2-groups .btn{flex:1;min-width:80px}' +
    '.v2-subs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}' +
    '.v2-search{width:100%;padding:10px 12px;border-radius:10px;border:1px solid var(--line);background:var(--panel-2);color:#fff;font:inherit;margin-bottom:10px}' +
    '.tn{border:1px solid var(--line);border-radius:12px;background:var(--panel);margin:6px 0;position:relative}' +
    '.tn-row{display:flex;align-items:center;gap:8px;padding:10px}' +
    '.tn-caret{width:26px;height:26px;border-radius:8px;border:1px solid var(--line);background:var(--panel-2);color:#fff;cursor:pointer;flex:none;font-size:13px;line-height:1}' +
    '.tn-caret.none{visibility:hidden}' +
    '.tn-main{flex:1 1 150px;min-width:0}.tn-main .name{font-weight:700;font-size:15px;overflow:hidden;text-overflow:ellipsis}.tn-main .sub{color:var(--muted);font-size:12.5px;margin-top:2px}.tn-row{flex-wrap:wrap}' +
    '.tn-act{display:flex;gap:6px;flex:none;align-items:center}' +
    '.tn-kids{margin-left:10px;padding-left:6px;border-left:2px solid var(--line)}' +
    '.tn-menu{position:absolute;right:8px;top:46px;z-index:20;background:var(--panel-2);border:1px solid var(--line);border-radius:10px;padding:6px;display:flex;flex-direction:column;gap:6px;min-width:150px;box-shadow:0 8px 24px #0008}' +
    '.v2-chk{display:flex;align-items:center;gap:10px;justify-content:space-between}' +
    '.v2-dot{display:inline-block;width:22px;height:22px;border-radius:50%;text-align:center;line-height:22px;font-size:12px;font-weight:800;margin-right:8px;background:var(--panel-2);color:#fff}' +
    '.v2-dot.ok{background:#1f7a46}.v2-dot.todo{background:#b07a1d}' +
    '#orgForm details{margin:8px 0}#orgForm summary{cursor:pointer;color:var(--gold,#d9a94e);font-weight:700;margin:6px 0}';
  document.head.appendChild(st);

  /* ---------- groups bar replaces the old buttons ---------- */
  Array.prototype.slice.call(tab.querySelectorAll('.toolbar')).forEach(function (t) { if (t.querySelector('[data-orgsec]')) t.style.display = 'none'; });
  var bar = document.createElement('div');
  bar.innerHTML = '<div class="v2-groups" id="v2Groups"></div><div class="v2-subs" id="v2Subs"></div>';
  tab.insertBefore(bar, tab.firstChild);

  function groupOf(secId) { return GROUPS.filter(function (g) { return g.subs.some(function (s) { return s[0] === secId; }); })[0] || GROUPS[0]; }
  function drawBars(secId) {
    var g = groupOf(secId); T.group = g.id;
    $('v2Groups').innerHTML = GROUPS.map(function (x) { return '<button class="btn btn-sm ' + (x.id === g.id ? 'btn-gold' : 'btn-line') + '" data-v2g="' + x.id + '">' + esc(x.label) + '</button>'; }).join('');
    $('v2Subs').innerHTML = g.subs.length > 1 ? g.subs.map(function (s) { return '<button class="btn btn-sm ' + (s[0] === secId ? 'btn-gold' : 'btn-line') + '" data-v2s="' + s[0] + '">' + esc(s[1]) + '</button>'; }).join('') : '';
  }
  bar.addEventListener('click', function (e) {
    var g = e.target.closest('[data-v2g]'), s = e.target.closest('[data-v2s]');
    if (g) orgShow(GROUPS.filter(function (x) { return x.id === g.getAttribute('data-v2g'); })[0].subs[0][0]);
    if (s) orgShow(s.getAttribute('data-v2s'));
  });

  /* ---------- month-end checklist section ---------- */
  var chk = document.createElement('div');
  chk.id = 'orgCheck'; chk.className = 'org-sec hidden';
  chk.innerHTML = '<div class="sub" style="margin-bottom:8px;">Do these in order once the month is over. Each line shows what is left to do right now.</div><div id="chkList"><div class="empty">Loading…</div></div>';
  tab.appendChild(chk);

  var _show = orgShow;
  orgShow = function (id) {
    if (id === 'orgCheck') {
      // the base function knows only its own sections: hide everything, show the checklist
      ORG.sec = id;
      document.querySelectorAll('.org-sec').forEach(function (e) { e.classList.toggle('hidden', e.id !== id); });
      if (!ORG.loaded) ORG.loaded = true;
      chkLoad();
    } else if (id === 'orgAppr' || id === 'orgSeats') {
      _show(id);
      var other = id === 'orgAppr' ? 'orgSeats' : 'orgAppr';
      // Move requests are shown in the same group; keep both lists fresh
      if (id === 'orgAppr') $('orgAppr').classList.remove('hidden');
      void other;
    } else _show(id);
    drawBars(id);
  };
  // the page's own tab-open code calls orgInit(), which calls the ORIGINAL orgShow; send it to ours
  var _init = typeof orgInit === 'function' ? orgInit : null;
  orgInit = function () { if (!ORG.loaded) { ORG.loaded = true; orgShow('orgSeats'); } else drawBars(ORG.sec || 'orgSeats'); };
  void _init;
  // old buttons (hidden) and the "Payout awaited" shortcut inside the page also call orgShow by name: fine, they reach ours

  function chkLoad() {
    var box = $('chkList');
    box.innerHTML = '<div class="empty">Loading…</div>';
    Promise.all([
      orgCall('adminOrgPayoutAwaited', {}).catch(function () { return {}; }),
      orgCall('adminOrgDiscrepancies', {}).catch(function () { return {}; }),
      orgCall('adminOrgRankRules', {}).catch(function () { return {}; }),
      orgCall('adminOrgListStatements', {}).catch(function () { return {}; })
    ]).then(function (a) {
      var aw = a[0] || {}, di = a[1] || {}, ru = a[2] || {}, sm = a[3] || {};
      var nAw = aw.success ? (aw.total || (aw.leads || []).length) : null;
      var nDi = di.success ? (di.discrepancies || []).length : null;
      var due = sm.success ? (sm.statements || []).filter(function (s) { return s['Status'] !== 'Paid'; }) : null;
      var dueAmt = due ? due.reduce(function (t, s) { return t + (Number(s['Net Payable']) || 0); }, 0) : 0;
      var lastClosed = ru.lastClosed || '', openMonth = ru.openMonth || '';
      function line(n, title, hint, doneFlag, btnLabel, target) {
        return '<div class="card"><div class="v2-chk"><div><div class="name"><span class="v2-dot ' + (doneFlag ? 'ok' : 'todo') + '">' + (doneFlag ? '✓' : n) + '</span>' + esc(title) + '</div>' +
          '<div class="sub" style="margin-top:4px;">' + hint + '</div></div><button class="btn ' + (doneFlag ? 'btn-line' : 'btn-gold') + ' btn-sm" data-v2go="' + target + '">' + esc(btnLabel) + '</button></div></div>';
      }
      box.innerHTML =
        line(1, 'Record lender payouts', nAw === null ? 'Could not load.' : (nAw ? '<b>' + nAw + '</b> disbursed lead(s) still have no payout recorded.' : 'Every disbursed lead has a payout recorded.'), nAw === 0, nAw ? 'Open list' : 'View', 'orgAwait') +
        line(2, 'Resolve discrepancies', nDi === null ? 'Could not load.' : (nDi ? '<b>' + nDi + '</b> payout(s) where the lender amount does not match ours.' : 'No open discrepancies.'), nDi === 0, nDi ? 'Resolve' : 'View', 'orgDisc') +
        line(3, 'Preview and close the month', 'Last closed: <b>' + esc(lastClosed || 'none yet') + '</b> · receipts now count in <b>' + esc(openMonth || '—') + '</b>. Preview first; closing books the overrides and updates ranks.', false, 'Open', 'orgRank') +
        line(4, 'Create statements', 'Run once on the fixed payout day, after the month is closed. Preview first.', false, 'Open', 'orgStmt') +
        line(5, 'Mark statements paid', due === null ? 'Could not load.' : (due.length ? '<b>' + due.length + '</b> statement(s) due, net ' + orgInr(dueAmt) + '.' : 'Nothing due.'), due !== null && due.length === 0, due && due.length ? 'Open' : 'View', 'orgStmt');
    });
  }
  $('chkList').addEventListener('click', function (e) { var b = e.target.closest('[data-v2go]'); if (b) orgShow(b.getAttribute('data-v2go')); });

  /* ---------- remove the old commission-share panel for good ---------- */
  ['orgShares'].forEach(function (id) { var el = $(id); if (el) el.parentNode.removeChild(el); });
  Array.prototype.slice.call($('orgAppr').children).forEach(function (el) { if (el.id !== 'orgMoves' && !(el.classList.contains('section-label') && /Move requests/i.test(el.textContent))) el.parentNode.removeChild(el); });

  /* ---------- the tree ---------- */
  $('orgNewSeat').textContent = '+ New team member';
  $('orgNewSeat').parentNode.insertAdjacentHTML('afterend', '<input class="v2-search" id="v2Search" placeholder="Search name, mobile or code">');
  $('v2Search').addEventListener('input', function () { T.q = this.value.trim().toLowerCase(); orgRenderSeats(); });

  function rules() { return T.rules || []; }
  function loadRulesOnce(force) {
    if (!force && T.rulesAt && Date.now() - T.rulesAt < 60000) return;
    T.rulesAt = Date.now();
    orgCall('adminOrgRankRules', {}).then(function (r) { if (r && r.success) { T.rules = r.rules || []; if (ORG.sec === 'orgSeats') orgRenderSeats(); } }).catch(function () { T.rulesAt = 0; });
  }
  function recruiterKey(key) { var r = rules().filter(function (x) { return x.key === key; })[0]; return !!(r && r.canRecruit); }
  function canAddBelow(s) { return s.code === 'HQ' || (s.status === 'Active' && s.role !== 'Support' && recruiterKey(s.heldRank)); }
  function matches(s, q) { return (String(s.code) + ' ' + String(s.name || '') + ' ' + String(s.mobile || '') + ' ' + String(s.territory || '') + ' ' + String(s.heldTitle || s.role || '')).toLowerCase().indexOf(q) !== -1; }

  function buildKids() { var kids = {}; ORG.seats.forEach(function (s) { (kids[s.parent || ''] = kids[s.parent || ''] || []).push(s); }); return kids; }
  function countBelow(kids, code) { var n = 0; (kids[code] || []).forEach(function (c) { n += 1 + countBelow(kids, c.code); }); return n; }

  function nodeHtml(s, kids, forceOpen, shown) {
    var ch = (kids[s.code] || []).filter(function (c) { return !shown || shown[c.code]; });
    var hasKids = (kids[s.code] || []).length > 0;
    var open = forceOpen || !!T.open[s.code];
    var vac = s.status === 'Vacant', inactive = s.status === 'Inactive', isHq = s.code === 'HQ', support = s.role === 'Support';
    var tag = s.status === 'Active' ? '' : vac ? ' <span class="tag warn">Vacant</span>' : ' <span class="tag bad">' + esc(s.status) + '</span>';
    var title = isHq ? 'Head office' : (support ? 'Support' : (s.heldTitle || s.role));
    var sub = [];
    if (!isHq && !vac && s.mobile) sub.push(esc(s.mobile) + (s.email ? ' · ' + esc(s.email) : ''));
    if (!isHq && !support && !vac) sub.push(orgInr(s.lastBusiness) + ' last month' + (s.monthsBelow ? ' · <b>' + s.monthsBelow + ' mo below target</b>' : '') + (s.monthsAtZero ? ' · ' + s.monthsAtZero + ' mo no business' : ''));
    var n = countBelow(kids, s.code);
    var menu = '';
    if (!isHq) {
      var items = [];
      items.push('<button class="btn btn-line btn-sm" data-oedit="' + escA(s.code) + '">' + (vac ? 'Assign person' : 'Edit') + '</button>');
      if (!vac && !inactive) items.push('<button class="btn btn-line btn-sm" data-oreset="' + escA(s.code) + '">Reset PIN</button>');
      if (s.locked) items.push('<button class="btn btn-ok btn-sm" data-ounlock="' + escA(s.code) + '">Unlock</button>');
      if ((s.monthsBelow || s.monthsAtZero) && !inactive && !support) items.push('<button class="btn btn-line btn-sm" data-ocounter="' + escA(s.code) + '">Reset counters</button>');
      if (!vac && !inactive) items.push('<button class="btn btn-bad btn-sm" data-odeact="' + escA(s.code) + '">Deactivate</button>');
      if (inactive) items.push('<button class="btn btn-ok btn-sm" data-orea="' + escA(s.code) + '">Reactivate</button>');
      if (T.menu === s.code) menu = '<div class="tn-menu">' + items.join('') + '</div>';
    }
    return '<div class="tn"><div class="tn-row">' +
      '<button class="tn-caret' + (hasKids ? '' : ' none') + '" data-v2tog="' + escA(s.code) + '">' + (open ? '▾' : '▸') + '</button>' +
      '<div class="tn-main"><div class="name">' + esc(isHq ? 'Head office' : (s.name || s.code)) + tag + (s.locked ? ' <span class="tag bad">Locked</span>' : '') + '</div>' +
      '<div class="sub">' + esc(s.code) + ' · ' + esc(title) + (s.territory ? ' · ' + esc(s.territory) : '') + (hasKids ? ' · ' + n + ' below' : '') + '</div>' +
      (sub.length ? '<div class="sub">' + sub.join('<br>') + '</div>' : '') + '</div>' +
      '<div class="tn-act">' + (canAddBelow(s) ? '<button class="btn btn-gold btn-sm" data-v2add="' + escA(s.code) + '">+ Add below</button>' : '') +
      (!isHq ? '<button class="btn btn-line btn-sm" data-v2menu="' + escA(s.code) + '" aria-label="More">⋯</button>' : '') + '</div></div>' + menu +
      (open && ch.length ? '<div class="tn-kids">' + ch.map(function (c) { return nodeHtml(c, kids, forceOpen, shown); }).join('') + '</div>' : '') + '</div>';
  }

  orgRenderSeats = function () {
    if (!ORG.seats.length) { $('orgSeatList').innerHTML = '<div class="empty">No team members.</div>'; return; }
    var kids = buildKids(), shown = null, force = false;
    if (T.q) {
      // show matches plus everyone above them
      shown = {}; force = true;
      var byCode = {}; ORG.seats.forEach(function (s) { byCode[s.code] = s; });
      ORG.seats.forEach(function (s) {
        if (!matches(s, T.q)) return;
        var c = s.code, guard = 0;
        while (c && !shown[c] && guard++ < 50) { shown[c] = 1; c = byCode[c] ? byCode[c].parent : ''; }
      });
    }
    var roots = (kids[''] || []).filter(function (s) { return !shown || shown[s.code]; });
    if (!T.q && !T.seeded) { T.seeded = true; roots.forEach(function (r) { T.open[r.code] = true; }); }
    $('orgSeatList').innerHTML = roots.length ? roots.map(function (r) { return nodeHtml(r, kids, force, shown); }).join('') : '<div class="empty">Nothing matches.</div>';
  };

  $('orgSeatList').addEventListener('click', function (e) {
    var tg = e.target.closest('[data-v2tog]'), ad = e.target.closest('[data-v2add]'), mn = e.target.closest('[data-v2menu]');
    if (tg) { var c = tg.getAttribute('data-v2tog'); T.open[c] = !T.open[c]; orgRenderSeats(); return; }
    if (mn) { var m = mn.getAttribute('data-v2menu'); T.menu = T.menu === m ? '' : m; orgRenderSeats(); return; }
    if (ad) { T.open[ad.getAttribute('data-v2add')] = true; orgOpenForm('', ad.getAttribute('data-v2add')); return; }
    if (e.target.closest('.tn-menu')) { T.menu = ''; setTimeout(orgRenderSeats, 0); }   // an action was chosen; the other handlers run first
  });
  document.addEventListener('click', function (e) { if (T.menu && !e.target.closest('.tn-menu') && !e.target.closest('[data-v2menu]')) { T.menu = ''; orgRenderSeats(); } });

  /* ---------- short add form ---------- */
  var form = $('orgForm');
  // parent / zone line
  var more = document.createElement('details'); more.id = 'orgfMore';
  more.innerHTML = '<summary>More details / special placement</summary>';
  var hdr = document.createElement('div');
  hdr.id = 'orgfUnder'; hdr.className = 'sub'; hdr.style.margin = '4px 0 8px';
  $('orgfCode').closest('.field').style.display = 'none';
  $('orgfName').closest('.field').parentNode.insertBefore(hdr, $('orgfName').closest('.field'));
  // move extras into the collapsible block (order matters for readability)
  ['orgfRole', 'orgfParent', 'orgfTerr', 'orgfPan', 'orgfGst', 'orgfAlias', 'orgfPcode', 'orgfNotes', 'orgfHeld', 'orgfHeldWhy'].forEach(function (id) {
    var el = $(id); if (!el) return; var f = el.closest('.field'); if (f) more.appendChild(f);
  });
  // zone stays outside, shown only when reporting to head office
  var zoneField = $('orgfZone').closest('.field');
  var emailField = $('orgfEmail').closest('.field');
  emailField.parentNode.insertBefore(zoneField, emailField.nextSibling);
  $('orgfErr').parentNode.insertBefore(more, $('orgfErr'));

  function parentSeat() { var c = $('orgfParent').value; return ORG.seats.filter(function (x) { return x.code === c; })[0]; }
  function refreshUnder() {
    var p = parentSeat(), editing = !!$('orgfCode').value;
    hdr.innerHTML = editing ? '' : 'Joins under <b>' + esc(p ? (p.name || p.code) : '—') + '</b> ' + (p ? '<span class="sub">(' + esc(p.code) + ' · ' + esc(p.code === 'HQ' ? 'Head office' : (p.heldTitle || p.role)) + ')</span>' : '') + '. Starts as a Partner; rank is earned. Open “More details” to change who they report to.';
    zoneField.style.display = (!editing && p && (p.zone === 'All' || p.code === 'HQ')) ? '' : 'none';
  }
  $('orgfParent').addEventListener('change', refreshUnder);

  var _open = orgOpenForm;
  orgOpenForm = function (code, parentCode) {
    _open(code);
    if (!code && parentCode) {
      var has = Array.prototype.some.call($('orgfParent').options, function (o) { return o.value === parentCode; });
      if (has) $('orgfParent').value = parentCode;
    }
    more.open = !!code;                       // editing someone: show all fields; adding: keep it short
    refreshUnder();
    if (!code) setTimeout(function () { $('orgfName').focus(); }, 300);
  };

  /* ---------- keep the tree fresh when data reloads, and start on People ---------- */
  var _load = orgLoadSeats;
  orgLoadSeats = function () { loadRulesOnce(false); return _load.apply(this, arguments); };
  if (ORG && ORG.loaded) { drawBars(ORG.sec || 'orgSeats'); orgRenderSeats(); } else drawBars('orgSeats');
})();
