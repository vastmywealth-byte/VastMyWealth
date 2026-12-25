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
    { id: 'money', label: 'Money', subs: [['orgCheck', 'Month-end checklist'], ['orgComm', 'Record commission'], ['orgStmt', 'Statements'], ['orgAwait', 'Payout awaited'], ['orgDisc', 'Discrepancies'], ['orgClaims', 'Claims & lender updates'], ['orgMela', 'Mela Mitra']] },
    { id: 'instant', label: 'Instant & Card leads', subs: [['orgInst', 'Instant & Card leads']] },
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

  /* ---------- claims + lender status section ---------- */
  var clm = document.createElement('div');
  clm.id = 'orgClaims'; clm.className = 'org-sec hidden';
  clm.innerHTML = '<div class="sub" style="margin-bottom:8px;">Disbursals that owners have reported, and which DSAs / lenders are updating their leads.</div><div id="clmList"><div class="empty">Loading…</div></div>';
  tab.appendChild(clm);

  function clmLoad() {
    var box = $('clmList');
    box.innerHTML = '<div class="empty">Loading…</div>';
    Promise.all([orgCall('adminClaimList', {}).catch(function (e) { return { error: e.message }; }), orgCall('adminDsaWeeklyStatus', {}).catch(function (e) { return { error: e.message }; })]).then(function (a) {
      var c = a[0] || {}, w = a[1] || {}, h = '';
      h += '<div class="sec" style="margin:4px 0 6px;font-weight:650">Disbursal claims</div>';
      if (!c.success) h += '<div class="empty">' + esc(c.error || 'Could not load claims. Add the adminClaimList route in AdminPortal.gs.') + '</div>';
      else {
        var open = (c.claims || []).filter(function (x) { return x.status === 'Awaiting' || x.status === 'Mismatch'; });
        var done = (c.claims || []).filter(function (x) { return !(x.status === 'Awaiting' || x.status === 'Mismatch'); });
        h += open.length ? open.map(function (x) {
          return '<div class="card" style="margin-bottom:8px;padding:10px 12px"><div style="display:flex;justify-content:space-between;gap:8px"><div><b>' + esc(x.customer) + '</b> · ' + esc(x.product) + ' <span class="sub">(' + esc(x.leadId) + ')</span>' +
            '<div class="sub">Reported by ' + esc(x.ownerName) + ' (' + esc(x.ownerSeat) + ') · ' + orgInr(x.amount) + ' on ' + esc(x.date) + ' · ' + (x.ageDays || 0) + ' days ago' + ((x.ageDays || 0) > (c.overdueDays || 15) ? ' · <b style="color:#B42318">overdue</b>' : '') + '</div>' +
            '<div class="sub">Sent to: ' + esc(x.sentTo) + (x.dsaStatus ? ' · Lender status: ' + esc(x.dsaStatus) : ' · no lender status yet') + (x.lenderAmount ? ' · Lender amount ' + orgInr(x.lenderAmount) : '') + '</div>' +
            (x.reference ? '<div class="sub">Reference: ' + esc(x.reference) + '</div>' : '') + (x.note ? '<div class="sub"><b>' + esc(x.note) + '</b></div>' : '') + '</div><span class="tag ' + (x.status === 'Mismatch' ? 'bad' : 'warn') + '">' + esc(x.status) + '</span></div>' +
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px"><input type="number" id="cla_' + esc(x.claimId) + '" value="' + (x.lenderAmount || x.amount) + '" title="Amount to book"><input id="cln_' + esc(x.claimId) + '" placeholder="Note (needed to reject)"></div>' +
            '<div style="display:flex;gap:6px;margin-top:8px"><button class="btn btn-sm btn-gold" data-clmok="' + esc(x.claimId) + '">Confirm &amp; book</button><button class="btn btn-sm btn-line" data-clmno="' + esc(x.claimId) + '">Reject</button></div></div>';
        }).join('') : '<div class="empty">No claims waiting.</div>';
        if (done.length) h += '<details style="margin:6px 0 12px"><summary class="sub" style="cursor:pointer">Recent decisions (' + done.length + ')</summary>' + done.slice(0, 40).map(function (x) {
          return '<div class="sub" style="padding:3px 0">' + esc(x.status) + ' · ' + esc(x.customer) + ' · ' + orgInr(x.amount) + ' · ' + esc(x.ownerName) + (x.resolvedBy ? ' · ' + esc(x.resolvedBy) : '') + '</div>'; }).join('') + '</details>';
      }
      h += '<div class="sec" style="margin:14px 0 6px;font-weight:650">DSAs and lenders holding open leads</div>';
      if (!w.success) h += '<div class="empty">' + esc(w.error || 'Could not load. Add the adminDsaWeeklyStatus route in AdminPortal.gs.') + '</div>';
      else h += (w.holders || []).length ? '<div style="overflow:auto"><table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="text-align:left;color:#667085"><th>Name</th><th>Open</th><th>No status</th><th>Last update</th><th>Mail</th></tr>' + w.holders.map(function (x) {
        return '<tr style="border-top:1px solid #E3E7EF"><td>' + esc(x.name) + (x.silent ? ' <span class="tag bad">silent</span>' : '') + ' <span class="sub">' + esc(x.kind) + '</span></td><td>' + x.open + '</td><td>' + x.noStatus + '</td><td>' + (x.lastUpdate ? fmtDate(x.lastUpdate) : '—') + '</td><td>' + (x.hasEmail ? (x.mails ? x.mails + ' sent' : 'not yet') : '<b style="color:#B42318">no e-mail</b>') + '</td></tr>';
      }).join('') + '</table></div>' : '<div class="empty">No open leads with any DSA / lender.</div>';
      box.innerHTML = h;
    });
  }
  $('clmList').addEventListener('click', function (e) {
    var ok = e.target.closest('[data-clmok]'), no = e.target.closest('[data-clmno]'), b = ok || no;
    if (!b) return;
    var id = b.getAttribute(ok ? 'data-clmok' : 'data-clmno');
    var amt = ($('cla_' + id) || {}).value, note = (($('cln_' + id) || {}).value || '').trim();
    if (no && !note) return showToast('Write the reason in the note box first', true);
    if (ok && !confirm('Book this disbursal for ' + orgInr(amt) + '? It will count as business.')) return;
    withBusy(b, ok ? 'Booking…' : 'Rejecting…', function () {
      return orgCall('adminClaimResolve', { claimId: id, decision: ok ? 'confirm' : 'reject', amount: amt, note: note }).then(function (r) {
        if (!r.success) return showToast(r.error || 'Failed', true);
        showToast(ok ? 'Booked' : 'Rejected'); clmLoad();
      });
    }).catch(function (er) { showToast(er.message, true); });
  });

  /* ---------- Mela Mitra: lender report, earnings, "lender has paid us" ---------- */
  var mel = document.createElement('div');
  mel.id = 'orgMela'; mel.className = 'org-sec hidden';
  mel.innerHTML = '<div id="melBox"><div class="empty">Loading…</div></div>';
  tab.appendChild(mel);

  function melLoad(msg) {
    var box = $('melBox');
    orgCall('adminMelaOverview', {}).then(function (r) {
      if (!r.success) { box.innerHTML = '<div class="empty">' + esc(r.error || 'Could not load. Add the adminMela routes in AdminPortal.gs and run setupMelaMitra().') + '</div>'; return; }
      var h = '';
      h += '<div class="sub" style="margin-bottom:8px">Mela Mitras: <b>' + r.mitras + '</b> · Instant-loan and card leads: <b>' + r.leads.total + '</b> (this month ' + r.leads.month + ', went to a lender ' + r.leads.clicked + ') · Waiting for lender payment: <b>' + orgInr(r.expected) + '</b> · Payable: <b>' + orgInr(r.payable) + '</b>' +
        ' · Rates: ' + r.rates.ilPct + '% instant loans, ' + orgInr(r.rates.ccFlat) + ' per card activated</div>';
      h += '<div class="sec" style="margin:10px 0 6px;font-weight:650">1. Lender report</div>' +
        '<div class="sub" style="margin-bottom:6px">Paste the rows Urban Money sent (copy from Excel, or CSV). A header row is best: Mobile, Product, Status, Amount, Date. Rows are matched to leads by mobile number.</div>' +
        '<textarea id="melText" rows="6" style="width:100%;font:13px monospace" placeholder="Mobile,Product,Status,Amount,Date\n9812345678,IL,Disbursed,150000,12/12/2026\n9812345679,CC,Activated,,13/12/2026"></textarea>' +
        '<div style="display:flex;gap:6px;margin-top:6px"><button class="btn btn-sm btn-gold" id="melGo">Process report</button><button class="btn btn-sm btn-line" id="melSheet">Process rows already on the Lender Report tab</button></div>' +
        '<div id="melRes" class="sub" style="margin-top:8px">' + (msg || '') + '</div>';
      var open = (r.earnings || []).filter(function (x) { return !x.released; }), done = (r.earnings || []).filter(function (x) { return x.released; });
      h += '<div class="sec" style="margin:16px 0 6px;font-weight:650">2. Waiting for the lender to pay us (' + open.length + ')</div>';
      if (open.length) {
        h += '<div style="overflow:auto"><table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="text-align:left;color:#667085"><th></th><th>Partner</th><th>Product</th><th>Customer</th><th>Loan</th><th>Earning</th><th></th></tr>' +
          open.map(function (x) {
            return '<tr style="border-top:1px solid #E3E7EF"><td><input type="checkbox" class="melck" value="' + esc(x['Earning ID']) + '"></td><td>' + esc(x['Payee']) + ' <span class="sub">' + esc(x['Seat Code']) + '</span></td><td>' + esc(x['Product']) + '<div class="sub">' + esc(x['Lender'] || '') + '</div></td><td>' + esc(x['Customer']) + '</td><td>' + (x['Disbursed Amount'] ? orgInr(x['Disbursed Amount']) : '—') + '</td><td><b>' + orgInr(x['Earning']) + '</b><div class="sub">' + esc(x['Basis']) + '</div></td><td><button class="btn btn-sm btn-line" data-melrev="' + esc(x['Earning ID']) + '">Reverse</button></td></tr>';
          }).join('') + '</table></div>' +
          '<div style="display:flex;gap:6px;align-items:center;margin-top:8px;flex-wrap:wrap"><label class="sub">Lender paid us on <input type="date" id="melDate" value="' + new Date().toISOString().slice(0, 10) + '"></label><button class="btn btn-sm btn-gold" id="melPaid">Lender has paid us: make payable</button><button class="btn btn-sm btn-line" id="melAll">Tick all</button></div>' +
          '<div class="sub" style="margin-top:6px">Ticked earnings go onto the Commission Ledger as Accrued. The month-end "Statements" step then pays them.</div>';
      } else h += '<div class="empty">Nothing waiting.</div>';
      if (done.length) h += '<details style="margin:12px 0"><summary class="sub" style="cursor:pointer">Already payable or paid (' + done.length + ')</summary>' + done.slice(0, 60).map(function (x) {
        return '<div class="sub" style="padding:3px 0">' + esc(x['Payee']) + ' · ' + esc(x['Product']) + ' · ' + esc(x['Customer']) + ' · ' + orgInr(x['Earning']) + '</div>'; }).join('') + '</details>';
      box.innerHTML = h;
    }).catch(function (e) { box.innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
  }
  function melShow(s) {
    var l = (s.lines || []).map(function (x) { return '<div>' + esc(x) + '</div>'; }).join('');
    return '<b>' + s.rows + ' rows read, ' + s.updated + ' leads updated, ' + s.earned + ' earnings booked, ' + s.check + ' need checking.</b>' + (l ? '<div style="margin-top:4px">' + l + '</div>' : '');
  }
  $('melBox').addEventListener('click', function (e) {
    var go = e.target.closest('#melGo'), sh = e.target.closest('#melSheet'), paid = e.target.closest('#melPaid'), all = e.target.closest('#melAll'), rev = e.target.closest('[data-melrev]');
    if (all) { var cks = document.querySelectorAll('.melck'), on = !Array.prototype.every.call(cks, function (c) { return c.checked; }); cks.forEach(function (c) { c.checked = on; }); return; }
    if (go || sh) {
      var text = go ? ($('melText').value || '').trim() : '';
      if (go && !text) return showToast('Paste the report rows first', true);
      withBusy(go || sh, 'Processing…', function () {
        return orgCall('adminMelaReport', { text: text, processOnly: !!sh }).then(function (r) {
          if (!r.success) return showToast(r.error || 'Failed', true);
          melLoad(melShow(r.summary));
        });
      }).catch(function (er) { showToast(er.message, true); });
    }
    if (paid) {
      var ids = Array.prototype.map.call(document.querySelectorAll('.melck:checked'), function (c) { return c.value; });
      if (!ids.length) return showToast('Tick at least one earning', true);
      if (!confirm('Mark ' + ids.length + ' earning(s) as paid to us by the lender? They become payable in the next statement.')) return;
      withBusy(paid, 'Saving…', function () {
        return orgCall('adminMelaRelease', { ids: ids, paidOn: ($('melDate') || {}).value }).then(function (r) {
          if (!r.success) return showToast(r.error || 'Failed', true);
          var x = r.result || {};
          showToast(x.moved + ' moved to payable' + ((x.skipped || []).length ? ', ' + x.skipped.length + ' skipped: ' + x.skipped.join('; ') : ''), (x.skipped || []).length > 0);
          melLoad();
        });
      }).catch(function (er) { showToast(er.message, true); });
    }
    if (rev) {
      var reason = prompt('Reason for cancelling this earning (recorded in the action log):');
      if (!reason || !reason.trim()) return;
      orgCall('adminMelaReverse', { id: rev.getAttribute('data-melrev'), reason: reason.trim() }).then(function (r) {
        if (!r.success) return showToast(r.error || 'Failed', true);
        showToast('Cancelled'); melLoad();
      }).catch(function (er) { showToast(er.message, true); });
    }
  });


  /* ---------- Instant Loan and Credit Card leads (tab "Instant Leads") ---------- */
  var ins = document.createElement('div');
  ins.id = 'orgInst'; ins.className = 'org-sec hidden';
  ins.innerHTML = '<div id="insBox"><div class="empty">Loading…</div></div>';
  tab.appendChild(ins);
  var INS = { rows: [], q: '', prod: '', status: '', days: '' };

  function insLoad() {
    var box = $('insBox');
    orgCall('adminInstantLeads', {}).then(function (r) {
      if (!r.success) { box.innerHTML = '<div class="empty">' + esc(r.error || 'Could not load. Add the adminInstant routes in AdminPortal.gs and add InstantAdmin.gs.') + '</div>'; return; }
      INS.rows = r.leads || [];
      var s = r.summary || {};
      box.innerHTML =
        '<div class="sub" style="margin-bottom:8px">Total <b>' + s.total + '</b> (instant loans ' + s.il + ', cards ' + s.cc + ') · this month ' + s.month + ' · went to a lender <b>' + s.clicked + '</b> · approved ' + s.approved + ' · rejected ' + s.rejected + ' · disbursed or activated <b>' + s.done + '</b>' + (r.truncated ? ' · showing the newest 3000' : '') + '</div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">' +
        '<input id="insQ" placeholder="Search name, mobile, partner, lender" style="flex:1;min-width:180px">' +
        '<select id="insP"><option value="">All products</option><option value="IL">Instant loans</option><option value="CC">Credit cards</option></select>' +
        '<select id="insS"><option value="">All status</option><option value="__click">Went to lender</option><option value="__noclick">Did not go to lender</option><option value="__new">No status yet</option><option>In process</option><option>Approved</option><option>Rejected</option><option>Disbursed</option><option>Activated</option></select>' +
        '<select id="insD"><option value="">All dates</option><option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select>' +
        '<button class="btn btn-sm btn-line" id="insCsv">Download</button></div>' +
        '<div id="insList"></div>';
      insDraw();
    }).catch(function (e) { box.innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
  }
  function insFiltered() {
    var q = INS.q.trim().toLowerCase(), cut = INS.days ? Date.now() - Number(INS.days) * 864e5 : 0;
    return INS.rows.filter(function (x) {
      if (INS.prod && x.product !== INS.prod) return false;
      if (cut && x.at < cut) return false;
      var f = INS.status;
      if (f === '__click' && !(x.clicks > 0)) return false;
      if (f === '__noclick' && x.clicks > 0) return false;
      if (f === '__new' && x.status) return false;
      if (f && f.charAt(0) !== '_' && x.status !== f) return false;
      if (q && (x.name + ' ' + x.mobile + ' ' + x.partner + ' ' + x.owner + ' ' + x.ownerName + ' ' + x.lender + ' ' + x.card + ' ' + x.source + ' ' + x.campaign).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  function insDraw() {
    var rows = insFiltered(), shown = rows.slice(0, 200);
    var h = '<div class="sub" style="margin-bottom:6px">' + rows.length + ' lead' + (rows.length === 1 ? '' : 's') + (rows.length > 200 ? ' (first 200 shown; the download has all)' : '') + '</div>';
    if (!rows.length) { $('insList').innerHTML = h + '<div class="empty">No leads match.</div>'; return; }
    h += '<div style="overflow:auto"><table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="text-align:left;color:#667085"><th>When</th><th>Customer</th><th>Product</th><th>Lender / card</th><th>Partner</th><th>Source</th><th>Status</th><th></th></tr>' +
      shown.map(function (x) {
        var went = x.clicks > 0 ? '<span style="color:#1a7f4b">Tapped Apply' + (x.clicks > 1 ? ' ×' + x.clicks : '') + '</span>' : '<span class="sub">Did not tap Apply</span>';
        return '<tr style="border-top:1px solid #E3E7EF;vertical-align:top"><td>' + fmtDate(x.at) + '</td>' +
          '<td><b>' + esc(x.name) + '</b><div class="sub">' + esc(x.mobile) + (x.email ? ' · ' + esc(x.email) : '') + '</div></td>' +
          '<td>' + (x.product === 'CC' ? 'Credit card' : esc(x.loanType || 'Instant loan')) + (x.amount ? '<div class="sub">' + orgInr(x.amount) + '</div>' : '') + '</td>' +
          '<td>' + esc(x.lender || '—') + (x.card ? '<div class="sub">' + esc(x.card) + '</div>' : '') + '<div>' + went + '</div></td>' +
          '<td>' + (x.owner ? esc(x.ownerName || x.owner) + '<div class="sub">' + esc(x.owner) + '</div>' : '<span class="sub">' + esc(x.partner || 'Direct') + '</span>') + '</td>' +
          '<td>' + esc(x.source || '—') + (x.campaign ? '<div class="sub">' + esc(x.campaign) + '</div>' : '') + '</td>' +
          '<td><b>' + esc(x.status || '—') + '</b>' + (x.disbursed ? '<div class="sub">' + orgInr(x.disbursed) + '</div>' : '') + '</td>' +
          '<td><button class="btn btn-sm btn-line" data-insset="' + escA(x.id) + '">Change status</button></td></tr>';
      }).join('') + '</table></div>';
    $('insList').innerHTML = h;
  }
  function insCsv() {
    var rows = insFiltered(), cols = [['at', 'Date'], ['name', 'Name'], ['mobile', 'Mobile'], ['email', 'Email'], ['product', 'Product'], ['loanType', 'Loan type'], ['amount', 'Amount'], ['lender', 'Lender'], ['card', 'Card'], ['clicks', 'Apply taps'], ['status', 'Status'], ['disbursed', 'Disbursed amount'], ['partner', 'Partner code'], ['owner', 'Owner seat'], ['ownerName', 'Owner name'], ['source', 'Source'], ['campaign', 'Campaign']];
    function c(v) { v = String(v === undefined || v === null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    var out = [cols.map(function (k) { return k[1]; }).join(',')].concat(rows.map(function (x) {
      return cols.map(function (k) { return c(k[0] === 'at' ? (x.at ? new Date(x.at).toISOString().slice(0, 19).replace('T', ' ') : '') : (k[0] === 'mobile' ? '\t' + x.mobile : x[k[0]])); }).join(',');
    })).join('\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + out], { type: 'text/csv' })); a.download = 'instant-card-leads.csv'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  $('insBox').addEventListener('input', function (e) { if (e.target.id === 'insQ') { INS.q = e.target.value; insDraw(); } });
  $('insBox').addEventListener('change', function (e) {
    if (e.target.id === 'insP') INS.prod = e.target.value; else if (e.target.id === 'insS') INS.status = e.target.value; else if (e.target.id === 'insD') INS.days = e.target.value; else return;
    insDraw();
  });
  $('insBox').addEventListener('click', function (e) {
    if (e.target.id === 'insCsv') { insCsv(); return; }
    var b = e.target.closest('[data-insset]'); if (!b) return;
    var id = b.getAttribute('data-insset'), lead = INS.rows.filter(function (x) { return x.id === id; })[0]; if (!lead) return;
    var opts = lead.product === 'CC' ? ['In process', 'Approved', 'Activated', 'Rejected', 'New'] : ['In process', 'Approved', 'Disbursed', 'Rejected', 'New'];
    var pick = prompt('Status for ' + lead.name + ' (' + (lead.product === 'CC' ? 'credit card' : 'instant loan') + '):\n' + opts.join(' / ') + '\n("New" clears the status)', lead.status || opts[0]);
    if (pick === null) return;
    pick = opts.filter(function (o) { return o.toLowerCase() === pick.trim().toLowerCase(); })[0];
    if (!pick) { showToast('Please type one of the listed statuses', true); return; }
    var amt = '';
    if (pick === 'Disbursed') { amt = prompt('Disbursed amount in rupees:', lead.amount || ''); if (amt === null) return; }
    if (pick === 'Disbursed' || pick === 'Activated') { if (!confirm('This books the partner\'s earning (if the lead belongs to a partner). Continue?')) return; }
    orgCall('adminInstantSetStatus', { leadId: id, status: pick, amount: amt }).then(function (r) {
      if (!r.success) { showToast(r.error || 'Not saved', true); return; }
      showToast('Saved' + (r.earned ? ' · earning booked' : '')); insLoad();
    }).catch(function (er) { showToast(er.message, true); });
  });

  var _show = orgShow;
  orgShow = function (id) {
    if (id === 'orgCheck' || id === 'orgClaims' || id === 'orgMela' || id === 'orgInst') {
      // the base function knows only its own sections: hide everything, show the checklist
      ORG.sec = id;
      document.querySelectorAll('.org-sec').forEach(function (e) { e.classList.toggle('hidden', e.id !== id); });
      if (!ORG.loaded) ORG.loaded = true;
      if (id === 'orgClaims') clmLoad(); else if (id === 'orgMela') melLoad(); else if (id === 'orgInst') insLoad(); else chkLoad();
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

  // call / email / WhatsApp buttons (same look as the lead cards); works on its own, no other file needed
  function contactRow(mobile, email) {
    var m = String(mobile || '').replace(/\D/g, '').slice(-10), em = String(email || '').trim();
    var h = (m.length === 10 ? '<a class="icon-btn" href="tel:' + m + '" title="Call" aria-label="Call">☎</a>' : '') +
      (m.length === 10 ? '<a class="icon-btn" href="https://wa.me/91' + m + '" target="_blank" rel="noopener" title="WhatsApp" aria-label="WhatsApp">✓</a>' : '') +
      (em && em.indexOf('@') > 0 ? '<a class="icon-btn" href="mailto:' + escA(em) + '" title="Email" aria-label="Email">✉</a>' : '');
    return h ? '<div class="icon-row" style="margin-top:6px;">' + h + '</div>' : '';
  }
  // partners that are not yet linked to any team seat (safety check before the old Partners list is dropped)
  function unlinkedHtml() {
    try {
      if (typeof ALL_PARTNERS === 'undefined' || !ALL_PARTNERS || !ALL_PARTNERS.length) return '';
      var linked = {}; ORG.seats.forEach(function (x) { if (x.partnerCode) linked[String(x.partnerCode)] = 1; });
      var left = ALL_PARTNERS.filter(function (p) { return p.partnerCode && !linked[String(p.partnerCode)]; });
      if (!left.length) return '';
      return '<div class="tn" style="border-color:#e0a800;"><div class="tn-row"><div class="tn-main"><div class="name">⚠ ' + left.length + ' partner' + (left.length === 1 ? '' : 's') + ' not yet linked to a team seat</div>' +
        '<div class="sub">Open the seat and put the partner code in “Linked code”.</div>' +
        left.map(function (p) { return '<div class="sub" style="margin-top:8px;"><b>' + esc(p.name || '—') + '</b> · ' + esc(p.partnerCode) + ' · ' + esc(p.mobile || '') + contactRow(p.mobile, p.email) + '</div>'; }).join('') + '</div></div></div>';
    } catch (e) { return ''; }
  }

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
      (sub.length ? '<div class="sub">' + sub.join('<br>') + '</div>' : '') + (!isHq && !vac ? contactRow(s.mobile, s.email) : '') + '</div>' +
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
    $('orgSeatList').innerHTML = (T.q ? '' : unlinkedHtml()) + (roots.length ? roots.map(function (r) { return nodeHtml(r, kids, force, shown); }).join('') : '<div class="empty">Nothing matches.</div>');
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
