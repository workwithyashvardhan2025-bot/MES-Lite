// MES-Lite frontend: vanilla JS single-page app (no build step)
const $app = document.getElementById('app');
const state = { token: localStorage.getItem('token'), user: null, org: '' };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => (n == null ? '' : Number(n).toLocaleString(undefined, { maximumFractionDigits: 3 }));
const dt = (s) => (s ? s.replace('T', ' ').slice(0, 16) : '');
const badge = (v) => `<span class="badge b-${esc(v)}">${esc(String(v).replace('_', ' '))}</span>`;
const $ = (sel, root = document) => root.querySelector(sel);

function toast(msg, isErr) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = isErr ? 'err' : ''; t.style.display = 'block';
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), isErr ? 5000 : 2500);
}

async function api(method, url, body) {
  const res = await fetch('/api' + url, {
    method, headers: { 'Content-Type': 'application/json', ...(state.token ? { Authorization: 'Bearer ' + state.token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {}; try { data = await res.json(); } catch {}
  if (res.status === 401 && state.token) { logout(); throw new Error('Session expired'); }
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}
const get = (u) => api('GET', u), post = (u, b) => api('POST', u, b || {}), put = (u, b) => api('PUT', u, b || {});

// run an async action, show errors as toasts
const act = (fn, okMsg) => async (e) => {
  if (e && e.preventDefault) e.preventDefault();
  try { await fn(e); if (okMsg) toast(okMsg); } catch (err) { toast(err.message, true); }
};
const formData = (form) => Object.fromEntries(new FormData(form).entries());
const can = (...roles) => state.user && (state.user.role === 'admin' || roles.includes(state.user.role));

function logout() { localStorage.removeItem('token'); state.token = null; state.user = null; render(); }

const PAGE_SIZE = 50;
async function fetchPage(path, params, page) {
  const qs = new URLSearchParams({ ...params, limit: PAGE_SIZE + 1, offset: page * PAGE_SIZE });
  for (const [k, v] of [...qs.entries()]) if (!v && v !== '0') qs.delete(k);
  const all = await get(`${path}?${qs}`);
  return { rows: all.slice(0, PAGE_SIZE), hasMore: all.length > PAGE_SIZE };
}
function pagerHtml(q, page, hasMore, placeholder = 'Search…', extra = '') {
  return `<div class="top" style="margin-bottom:10px"><form class="row" data-search><input name="q" value="${esc(q)}" placeholder="${esc(placeholder)}" style="min-width:190px">${extra}<button class="sec">Search</button></form>
    <div class="row"><button type="button" class="sec" data-pg="-1" ${page <= 0 ? 'disabled' : ''}>← Prev</button><span class="muted">Page ${page + 1}</span><button type="button" class="sec" data-pg="1" ${hasMore ? '' : 'disabled'}>Next →</button></div></div>`;
}
function wirePager(root, stateObj, reload) {
  const sf = $('[data-search]', root);
  if (sf) sf.onsubmit = (e) => { e.preventDefault(); Object.assign(stateObj, formData(sf), { page: 0 }); reload(); };
  root.querySelectorAll('[data-pg]').forEach((b) => (b.onclick = () => { stateObj.page = Math.max(0, stateObj.page + Number(b.dataset.pg)); reload(); }));
}

// ---------- routing ----------
const routes = {
  dashboard: ['Dashboard', viewDashboard], items: ['Items', viewItems], stock: ['Inventory', viewStock],
  wo: ['Work Orders', viewWorkOrders], po: ['Purchasing', viewPurchasing], ship: ['Shipments', viewShipments], quality: ['Quality', viewQuality], trace: ['Traceability', viewTrace], data: ['Import / Export', viewData], team: ['Team', viewTeam, true], audit: ['Audit log', viewAudit, true], account: ['Account', viewAccount, false, true],
};
const hashParts = () => location.hash.replace(/^#\/?/, '').split('/');

const NAV_GROUPS = [
  ['Operations', ['dashboard', 'wo', 'stock', 'items']],
  ['Supply & Shipping', ['po', 'ship']],
  ['Quality & Trace', ['quality', 'trace']],
  ['Admin & Data', ['data', 'team', 'audit']],
];

async function render() {
  if (!state.token) return viewAuth();
  if (!state.user) {
    try { const me = await get('/me'); state.user = me.user; state.org = me.org; } catch { return viewAuth(); }
  }
  const [page, arg, arg2] = hashParts();
  const key = routes[page] ? page : 'dashboard';
  const [, fn, adminOnly] = routes[key];
  if (adminOnly && state.user.role !== 'admin') { location.hash = '#/dashboard'; return; }
  const sideNav = NAV_GROUPS.map(([group, keys]) => {
    const links = keys.filter((k) => { const r = routes[k]; return r && !r[3] && (!r[2] || state.user.role === 'admin'); })
      .map((k) => `<a href="#/${k}" class="${k === key ? 'active' : ''}">${routes[k][0]}</a>`).join('');
    return links ? `<div class="nav-group">${group}</div><nav>${links}</nav>` : '';
  }).join('');
  $app.innerHTML = `<div class="shell">
    <aside class="sidebar" id="side"><div class="brand"><span>MES-Lite</span></div>${sideNav}</aside>
    <div class="content">
      <div class="topbar">
        <div class="row" style="align-items:center;min-width:0"><button type="button" class="sec" id="menubtn">☰</button><span class="org">${esc(state.org)}</span></div>
        <div class="who"><a href="#/account">${esc(state.user.name)}</a>${badge(state.user.role)}<button type="button" class="sec" id="lo" style="padding:4px 10px;font-size:12px">Log out</button></div>
      </div>
      <main id="main"><p class="muted">Loading…</p></main>
    </div>
  </div>`;
  $('#menubtn').onclick = () => $('#side').classList.toggle('open');
  $('#side').querySelectorAll('a').forEach((a) => (a.onclick = () => $('#side').classList.remove('open')));
  $('#lo').onclick = (e) => { e.preventDefault(); logout(); };
  try { await fn($('#main'), arg, arg2); } catch (err) { $('#main').innerHTML = `<div class="card neg">${esc(err.message)}</div>`; }
}
window.addEventListener('hashchange', render);

// ---------- auth ----------
function viewAuth(mode = 'login') {
  $app.innerHTML = `<div class="auth"><div class="card"><h1>MES-Lite</h1>
    <p class="muted">Work orders, inventory and quality records for your shop floor.</p>
    <form id="f">
      ${mode === 'register' ? `<label>Company name<input name="org_name" required></label><label>Your name<input name="name" required></label>` : ''}
      <label>Email<input name="email" type="email" required autocomplete="username"></label>
      <label>Password${mode === 'register' ? ' (min 8 characters)' : ''}<input name="password" type="password" required autocomplete="${mode === 'register' ? 'new-password' : 'current-password'}"></label>
      <button style="width:100%">${mode === 'register' ? 'Create company account' : 'Log in'}</button>
    </form>
    <p class="muted" style="margin-top:14px"><a href="#" id="sw">${mode === 'register' ? 'Have an account? Log in' : 'New company? Sign up'}</a></p>
  </div></div>`;
  $('#sw').onclick = (e) => { e.preventDefault(); viewAuth(mode === 'login' ? 'register' : 'login'); };
  $('#f').onsubmit = act(async (e) => {
    const r = await post(mode === 'register' ? '/auth/register' : '/auth/login', formData(e.target));
    state.token = r.token; state.user = r.user; localStorage.setItem('token', r.token);
    const me = await get('/me'); state.org = me.org;
    location.hash = '#/dashboard'; render();
  });
}

// ---------- dashboard ----------
async function viewDashboard(el) {
  const d = await get('/dashboard');
  const w = d.work_orders;
  el.innerHTML = `<h1>Dashboard</h1>
  <div class="grid">
    <div class="stat"><div class="n">${w.released + w.in_progress}</div><div class="l">Active work orders (${w.in_progress} running)</div></div>
    <div class="stat"><div class="n">${w.planned}</div><div class="l">Planned</div></div>
    <div class="stat"><div class="n ${d.overdue ? 'neg' : ''}">${d.overdue}</div><div class="l">Overdue</div></div>
    <div class="stat"><div class="n">${num(d.output_30d.produced)}</div><div class="l">Units produced (30d)${d.output_30d.scrap_rate != null ? ` · ${d.output_30d.scrap_rate}% scrap` : ''}</div></div>
    <div class="stat"><div class="n">${d.inspections_30d.pass_rate == null ? '–' : d.inspections_30d.pass_rate + '%'}</div><div class="l">Inspection pass rate (30d)</div></div>
    <div class="stat"><div class="n ${d.ncrs.open ? 'neg' : ''}">${d.ncrs.open}</div><div class="l">Open NCRs</div></div>
    <div class="stat"><div class="n ${d.held_lots.length ? 'neg' : ''}">${d.held_lots.length}</div><div class="l">Lots on quality hold</div></div>
  </div>
  ${d.held_lots.length ? `<div class="card" style="margin-top:16px"><h2>Lots on quality hold</h2><div class="tablewrap"><table><tr><th>SKU</th><th>Lot</th><th class="right">Quantity held</th><th>Reason</th><th></th></tr>
    ${d.held_lots.map((l) => `<tr><td>${esc(l.sku)}</td><td>${esc(l.lot)}</td><td class="right neg">${num(l.balance)} ${esc(l.uom)}</td><td>${esc(l.hold_reason)}</td><td><a href="#/quality">Review →</a></td></tr>`).join('')}</table></div></div>` : ''}
  <div class="card" style="margin-top:16px"><h2>Low stock (at or below reorder point)</h2>
  ${d.low_stock.length ? `<div class="tablewrap"><table><tr><th>SKU</th><th>Name</th><th class="right">On hand</th><th class="right">Reorder point</th></tr>
    ${d.low_stock.map((i) => `<tr><td>${esc(i.sku)}</td><td>${esc(i.name)}</td><td class="right neg">${num(i.on_hand)} ${esc(i.uom)}</td><td class="right">${num(i.reorder_point)}</td></tr>`).join('')}</table></div>`
    : '<p class="muted">Nothing is low right now.</p>'}</div>`;
}

// ---------- items ----------
async function viewItems(el, _, __, pg = { q: '', page: 0 }) {
  const { rows: items, hasMore } = await fetchPage('/items', { q: pg.q }, pg.page);
  el.innerHTML = `<h1>Items</h1>
  ${can('planner') ? `<p class="muted">Already have a list? <a href="#/data">Import items, BOMs and opening stock from CSV</a>.</p>` : ''}
  ${can('planner') ? `<div class="card"><h2>Add item</h2><form id="f" class="inline">
    <label>SKU<input name="sku" required></label><label>Name<input name="name" required></label>
    <label>UoM<input name="uom" value="pcs" required style="min-width:70px;width:80px"></label>
    <label>Type<select name="type"><option value="raw">Raw material</option><option value="wip">WIP</option><option value="finished">Finished good</option></select></label>
    <label>Reorder point<input name="reorder_point" type="number" min="0" step="any" value="0" style="min-width:90px;width:110px"></label>
    <button>Add</button></form></div>` : ''}
  <div class="card">${pagerHtml(pg.q, pg.page, hasMore, 'Search SKU or name…')}<div class="tablewrap"><table><tr><th>SKU</th><th>Name</th><th>Type</th><th class="right">On hand</th><th class="right">Reorder pt</th><th></th></tr>
  ${items.map((i) => `<tr><td>${esc(i.sku)}</td><td>${esc(i.name)}${i.active ? '' : ' <span class="muted">(inactive)</span>'}</td><td>${esc(i.type)}</td>
    <td class="right ${i.reorder_point > 0 && i.on_hand <= i.reorder_point ? 'neg' : ''}">${num(i.on_hand)} ${esc(i.uom)}</td><td class="right">${num(i.reorder_point)}</td>
    <td class="right">${i.type !== 'raw' || can('planner') ? `<button class="sec" data-bom="${i.id}">BOM</button>` : ''}
      ${can('planner') ? `<button class="sec" data-edit="${i.id}">Edit</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No items found.</td></tr>'}
  </table></div></div><div id="edit"></div><div id="bom"></div>`;
  wirePager(el, pg, () => viewItems(el, null, null, pg));
  const f = $('#f');
  if (f) f.onsubmit = act(async (e) => { await post('/items', formData(e.target)); viewItems(el, null, null, pg); }, 'Item added');
  el.querySelectorAll('[data-bom]').forEach((b) => (b.onclick = () => showBom(Number(b.dataset.bom), items, el)));
  el.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => showEdit(Number(b.dataset.edit), items, el)));
}

function showEdit(id, items, el) {
  const i = items.find((x) => x.id === id);
  const box = $('#edit', el);
  box.innerHTML = `<div class="card"><h2>Edit item: ${esc(i.sku)}</h2><form id="ef" class="inline">
    <label>SKU<input name="sku" value="${esc(i.sku)}" required></label><label>Name<input name="name" value="${esc(i.name)}" required></label>
    <label>UoM<input name="uom" value="${esc(i.uom)}" required style="min-width:70px;width:80px"></label>
    <label>Type<select name="type">${[['raw', 'Raw material'], ['wip', 'WIP'], ['finished', 'Finished good']].map(([v, t]) => `<option value="${v}" ${v === i.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>Reorder point<input name="reorder_point" type="number" min="0" step="any" value="${i.reorder_point}" style="min-width:90px;width:110px"></label>
    <label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" name="active" ${i.active ? 'checked' : ''} style="min-width:0"> Active</label>
    <button>Save</button><button type="button" class="sec" id="ecancel">Cancel</button></form>
    <p class="muted">Only WIP and Finished good items can be produced on a work order.</p></div>`;
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  $('#ecancel', box).onclick = () => (box.innerHTML = '');
  $('#ef', box).onsubmit = act(async (e) => {
    const d = formData(e.target); d.active = e.target.elements.namedItem('active').checked;
    await put('/items/' + id, d); viewItems(el);
  }, 'Item updated');
}

function bomTreeHtml(nodes) {
  if (!nodes.length) return '';
  return `<ul class="tree">${nodes.map((n) => `<li><b>${esc(n.sku)}</b> – ${esc(n.name)} <span class="muted">(${esc(n.type)}) · ${num(n.per_unit)}/unit → <b>${num(n.extended_qty)} ${esc(n.uom)}</b> · ${num(n.available)} avail${n.held > 0 ? `, ${num(n.held)} held` : ''}</span>${bomTreeHtml(n.children)}</li>`).join('')}</ul>`;
}
function bomRollupTable(rows) {
  return `<div class="tablewrap"><table><tr><th>Component</th><th class="right">Gross req</th><th class="right">Net req (after WIP)</th><th class="right">Available</th><th>Status</th></tr>
    ${rows.map((r) => `<tr><td>${esc(r.sku)} – ${esc(r.name)}</td><td class="right">${num(r.gross_required)} ${esc(r.uom)}</td><td class="right">${num(r.net_required)} ${esc(r.uom)}</td><td class="right">${num(r.available)} ${esc(r.uom)}</td><td>${r.short > 0 ? `<span class="neg">short ${num(r.short)}</span>` : '<span class="pos">OK</span>'}${r.held > 0 ? ` <span class="neg">· ${num(r.held)} held</span>` : ''}</td></tr>`).join('')}
  </table></div>`;
}

async function showBom(id, items, el) {
  const item = items.find((i) => i.id === id);
  const lines = await get(`/items/${id}/bom`);
  const editable = can('planner');
  const comps = items.filter((i) => i.id !== id && i.active);
  const box = $('#bom', el);
  box.innerHTML = `<div class="card"><h2>Bill of materials: ${esc(item.sku)} – ${esc(item.name)}</h2>
    <p class="muted">Quantity of each component consumed per 1 ${esc(item.uom)} produced.</p>
    <form id="bf"><div id="bl"></div>
    ${editable ? `<div class="row" style="margin-top:8px"><button type="button" class="sec" id="addl">+ Add component</button><button>Save BOM</button></div>` : ''}</form></div>
    <div class="card" id="bexp"><div class="top"><h2>Multi-level BOM explosion</h2>
      <form id="ef" class="row"><label style="flex-direction:row;align-items:center;gap:6px">Qty<input name="qty" type="number" min="0.000001" step="any" value="1" style="width:90px;min-width:70px"></label><button class="sec">Calculate</button></form></div>
      <div id="exout"></div></div>`;
  const bl = $('#bl', box);
  const line = (l = {}) => `<div class="row" style="margin-bottom:6px"><label>Component<select name="c" ${editable ? '' : 'disabled'}>
    ${comps.map((c) => `<option value="${c.id}" ${c.id === l.component_id ? 'selected' : ''}>${esc(c.sku)} – ${esc(c.name)}</option>`).join('')}</select></label>
    <label>Qty per unit<input name="q" type="number" min="0.000001" step="any" value="${l.qty ?? 1}" ${editable ? '' : 'disabled'} style="width:110px;min-width:90px"></label>
    ${editable ? '<button type="button" class="danger" data-rm>Remove</button>' : ''}</div>`;
  const wire = () => bl.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => b.parentElement.remove()));
  bl.innerHTML = lines.map(line).join('') || (editable ? '' : '<p class="muted">No BOM defined.</p>');
  wire();
  const loadExp = async () => {
    const q = Number($('[name=qty]', $('#ef', box)).value) || 1;
    const exp = await get(`/items/${id}/bom/explode?qty=${encodeURIComponent(q)}`);
    $('#exout', box).innerHTML = exp.tree.length
      ? `${bomTreeHtml(exp.tree)}<h2 style="margin-top:12px">Leaf material rollup (${num(exp.qty)} ${esc(item.uom)})</h2>${bomRollupTable(exp.rollup)}`
      : '<p class="muted">No BOM components to explode.</p>';
  };
  $('#ef', box).onsubmit = act(async () => { await loadExp(); });
  loadExp();
  if (!editable) return;
  $('#addl', box).onclick = () => { if (!comps.length) return toast('Add component items first', true); bl.insertAdjacentHTML('beforeend', line()); wire(); };
  $('#bf', box).onsubmit = act(async () => {
    const rows = [...bl.children].map((r) => ({ component_id: Number($('[name=c]', r).value), qty: Number($('[name=q]', r).value) }));
    await put(`/items/${id}/bom`, { lines: rows });
    await loadExp();
  }, 'BOM saved');
}

// ---------- inventory ----------
async function viewStock(el, _, __, pg = { q: '', page: 0 }) {
  const [items, { rows: moves, hasMore }] = await Promise.all([get('/items?limit=1000'), fetchPage('/stock/movements', { q: pg.q }, pg.page)]);
  el.innerHTML = `<h1>Inventory</h1>
  ${can('planner', 'operator') ? `<div class="card"><h2>Record movement</h2><form id="f" class="inline">
    <label>Item<select name="item_id" required>${items.filter((i) => i.active).map((i) => `<option value="${i.id}">${esc(i.sku)} – ${esc(i.name)}</option>`).join('')}</select></label>
    <label>Type<select name="type"><option value="receipt">Receipt (+)</option><option value="issue">Issue (−)</option><option value="adjust">Adjustment (± signed)</option></select></label>
    <label>Quantity<input name="qty" type="number" step="any" required style="width:110px;min-width:90px"></label>
    <label>Lot <span title="Receipt: lot to assign. Issue: lot to take from; blank = oldest lots first">(blank on issue = oldest first)</span><input name="lot" style="width:150px;min-width:90px"></label>
    <label>Note<input name="note" placeholder="Required for adjustments"></label>
    <button>Record</button></form></div>` : ''}
  <div class="card"><h2>Stock levels</h2><div class="tablewrap"><table><tr><th>SKU</th><th>Name</th><th class="right">On hand</th></tr>
    ${items.map((i) => `<tr><td>${esc(i.sku)}</td><td>${esc(i.name)}</td><td class="right">${num(i.on_hand)} ${esc(i.uom)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">No items yet.</td></tr>'}
  </table></div></div>
  <div class="card"><h2>Recent movements</h2>${pagerHtml(pg.q, pg.page, hasMore, 'Search SKU, lot or note…')}<div class="tablewrap"><table><tr><th>When</th><th>Item</th><th>Type</th><th class="right">Qty</th><th>Lot</th><th>Note</th><th>By</th></tr>
    ${moves.map((m) => `<tr><td>${dt(m.created_at)}</td><td>${esc(m.sku)}</td><td>${esc(m.type)}</td><td class="right ${m.qty < 0 ? 'neg' : 'pos'}">${m.qty > 0 ? '+' : ''}${num(m.qty)}</td><td>${esc(m.lot)}</td><td>${esc(m.note)}</td><td>${esc(m.user_name)}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">No movements found.</td></tr>'}
  </table></div></div>`;
  wirePager(el, pg, () => viewStock(el, null, null, pg));
  const f = $('#f');
  if (f) f.onsubmit = act(async (e) => { await post('/stock/movements', formData(e.target)); viewStock(el, null, null, pg); }, 'Movement recorded');
}

// ---------- work orders ----------
async function viewWorkOrders(el, arg, _, pg = { q: '', status: '', page: 0 }) {
  if (arg) return viewWODetail(el, arg);
  const [items, { rows: wos, hasMore }] = await Promise.all([get('/items?limit=1000'), fetchPage('/work-orders', { q: pg.q, status: pg.status }, pg.page)]);
  const finished = items.filter((i) => i.active && i.type !== 'raw');
  const stOpts = ['', 'planned', 'released', 'in_progress', 'completed', 'cancelled'].map((s) => `<option value="${s}" ${s === pg.status ? 'selected' : ''}>${s ? s.replace('_', ' ') : 'All statuses'}</option>`).join('');
  el.innerHTML = `<h1>Work Orders</h1>
  ${can('planner') ? `<div class="card"><h2>New work order</h2><form id="f" class="inline">
    <label>Item to produce<select name="item_id" required>${finished.map((i) => `<option value="${i.id}">${esc(i.sku)} – ${esc(i.name)}</option>`).join('')}</select></label>
    <label>Quantity<input name="qty" type="number" min="0.000001" step="any" required style="width:110px;min-width:90px"></label>
    <label>Due date<input name="due_date" type="date"></label>
    <label>Notes<input name="notes"></label><button ${finished.length ? '' : 'disabled'}>Create</button></form>
    <p class="muted">Only items typed <b>WIP</b> or <b>Finished good</b> can be produced${finished.length ? '' : ', and you have none yet'}. Change an item's type with <b>Edit</b> on the Items page.</p></div>` : ''}
  <div class="card">${pagerHtml(pg.q, pg.page, hasMore, 'Search WO#, SKU or lot…', `<select name="status">${stOpts}</select>`)}<div class="tablewrap"><table><tr><th>Number</th><th>Item</th><th class="right">Qty</th><th>Status</th><th>Due</th><th class="right">Produced</th></tr>
  ${wos.map((w) => `<tr class="click" data-id="${w.id}"><td><b>${esc(w.number)}</b></td><td>${esc(w.sku)} – ${esc(w.item_name)}</td><td class="right">${num(w.qty)} ${esc(w.uom)}</td><td>${badge(w.status)}</td>
    <td class="${w.due_date && w.due_date < new Date().toISOString().slice(0, 10) && ['planned', 'released', 'in_progress'].includes(w.status) ? 'neg' : ''}">${esc(w.due_date)}</td><td class="right">${w.status === 'completed' ? num(w.produced_qty) : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No work orders found.</td></tr>'}
  </table></div></div>`;
  wirePager(el, pg, () => viewWorkOrders(el, null, null, pg));
  el.querySelectorAll('tr.click').forEach((r) => (r.onclick = () => (location.hash = '#/wo/' + r.dataset.id)));
  const f = $('#f');
  if (f) f.onsubmit = act(async (e) => { const r = await post('/work-orders', formData(e.target)); toast(r.number + ' created'); viewWorkOrders(el, null, null, pg); });
}

async function viewWODetail(el, id) {
  const w = await get('/work-orders/' + id);
  const short = w.materials.some((m) => m.short > 0);
  const rem = Math.max(0, w.qty - w.produced_qty - w.scrap_qty);
  const canEdit = ['planned', 'released'].includes(w.status) && can('planner');
  const reload = () => viewWODetail(el, id);
  el.innerHTML = `<div class="top"><h1>${esc(w.number)} ${badge(w.status)}</h1><a href="#/wo">← All work orders</a></div>
  <div class="card"><p><b>${esc(w.item.sku)}</b> – ${esc(w.item.name)} · Quantity <b>${num(w.qty)} ${esc(w.item.uom)}</b>${w.due_date ? ' · Due ' + esc(w.due_date) : ''}</p>
    ${w.notes ? `<p class="muted">${esc(w.notes)}</p>` : ''}
    ${w.status === 'completed' || (w.status === 'in_progress' && w.produced_qty + w.scrap_qty > 0)
      ? `<p>${w.status === 'completed' ? 'Produced' : 'Produced so far'} <b>${num(w.produced_qty)}</b>, scrap <b>${num(w.scrap_qty)}</b>${w.lot ? ' · Lot <code>' + esc(w.lot) + '</code>' : ''}</p>` : ''}
    <div class="row" id="acts">
      ${w.status === 'planned' && can('planner') ? '<button data-a="release">Release</button>' : ''}
      ${w.status === 'released' && can('planner', 'operator') ? '<button data-a="start">Start</button>' : ''}
      ${canEdit ? '<button class="sec" id="wedit">Edit</button>' : ''}
      ${['planned', 'released', 'in_progress'].includes(w.status) && can('planner') ? '<button class="danger" data-a="cancel">Cancel</button>' : ''}
    </div>
    <div id="webox"></div>
    ${w.status === 'in_progress' && can('planner', 'operator') ? `<form id="cf" style="margin-top:12px">
      <div class="row">
        <label>Good qty produced<input name="produced_qty" type="number" min="0" step="any" value="${rem}" required style="width:130px;min-width:100px"></label>
        <label>Scrap qty<input name="scrap_qty" type="number" min="0" step="any" value="0" style="width:110px;min-width:90px"></label>
        <label>Output lot (blank = ${esc(w.number)})<input name="lot" style="width:150px;min-width:100px"></label>
      </div>
      ${w.materials.some((m) => (m.lots || []).some((l) => l.lot)) ? `<div class="row" style="margin-top:8px">
        ${w.materials.filter((m) => (m.lots || []).some((l) => l.lot)).map((m) => `<label>${esc(m.sku)} lot<select data-pick="${m.component_id}"><option value="">Auto (FIFO)</option>${m.lots.filter((l) => l.lot).map((l) => `<option value="${esc(l.lot)}">${esc(l.lot)} (${num(l.balance)} ${esc(m.uom)})</option>`).join('')}</select></label>`).join('')}
      </div>` : ''}
      <div class="row" style="margin-top:10px">
        <button>Complete &amp; close WO</button>
        <button type="button" class="sec" id="part">Record partial output</button>
      </div></form>` : ''}
  </div>
  <div class="card"><h2>Materials (BOM × quantity)</h2>${w.materials.length ? `<div class="tablewrap"><table><tr><th>Component</th><th class="right">Required</th><th class="right">${w.status === 'completed' ? 'Consumed' : 'Available'}</th><th>${w.status === 'completed' ? 'Post-production stock' : 'Availability'}</th></tr>
    ${w.materials.map((m) => `<tr><td>${esc(m.sku)} – ${esc(m.name)}</td><td class="right">${num(m.required)} ${esc(m.uom)}${w.status === 'in_progress' && m.consumed > 0 ? ` <span class="muted">(${num(m.consumed)} used)</span>` : ''}</td><td class="right">${w.status === 'completed' ? num(m.consumed || 0) : num(m.on_hand)} ${esc(m.uom)}</td><td>${w.status === 'completed' ? `${num(m.on_hand)} ${esc(m.uom)} remaining` : m.short > 0 ? `<span class="neg">short ${num(m.short)}</span>` : '<span class="pos">OK</span>'}${w.status !== 'completed' && m.held > 0 ? ` <span class="neg">· ${num(m.held)} ${esc(m.uom)} on quality hold (not usable)</span>` : ''}</td></tr>`).join('')}</table></div>
    ${short && !['completed', 'cancelled'].includes(w.status) ? '<p class="neg">Material shortage: completion will be blocked until stock is received.</p>' : ''}`
    : '<p class="muted">No BOM defined for this item; no materials will be consumed.</p>'}</div>
  ${w.bom_rollup && w.bom_rollup.length ? `<div class="card"><h2>Multi-level raw material rollup</h2>${bomRollupTable(w.bom_rollup)}</div>` : ''}
  ${w.lots_consumed.length || w.lots_produced.length ? `<div class="card"><h2>Lot traceability</h2>
    ${w.lots_consumed.length ? `<p><b>Consumed:</b> ${w.lots_consumed.map((l) => traceLink(l.item_id, l.lot, `${l.sku} ${l.lot ? 'lot ' + l.lot : '(no lot)'} × ${num(l.qty)}`)).join(' · ')}</p>` : ''}
    ${w.lots_produced.length ? `<p><b>Produced:</b> ${w.lots_produced.map((l) => traceLink(l.item_id, l.lot, `${l.sku} lot ${l.lot} × ${num(l.qty)}`)).join(' · ')}</p>` : ''}
    <p class="muted">Click a lot to see where it came from and where it went.</p></div>` : ''}
  <div class="card"><h2>Quality</h2>
    ${w.inspections.length ? `<table><tr><th>When</th><th>Type</th><th>Result</th><th>Notes</th></tr>${w.inspections.map((i) => `<tr><td>${dt(i.created_at)}</td><td>${esc(i.type)}</td><td>${badge(i.result)}</td><td>${esc(i.notes)}</td></tr>`).join('')}</table>` : '<p class="muted">No inspections recorded.</p>'}
    ${w.ncrs.length ? `<p>NCRs: ${w.ncrs.map((n) => `${esc(n.number)} ${badge(n.status)}`).join(' · ')}</p>` : ''}
    ${can('quality', 'operator') ? `<p><a href="#/quality">Record an inspection →</a></p>` : ''}</div>
  <div class="card"><h2>History</h2>${w.history.map((h) => `<div>${dt(h.created_at)} · <b>${esc(h.action)}</b> by ${esc(h.user_name)}</div>`).join('')}</div>`;
  el.querySelectorAll('[data-a]').forEach((b) => (b.onclick = act(async () => {
    const a = b.dataset.a; if (a === 'cancel' && !confirm('Cancel this work order?')) return;
    await post(`/work-orders/${id}/${a}`); reload();
  }, 'Updated')));
  if (canEdit) {
    $('#wedit').onclick = () => {
      const box = $('#webox');
      if (box.innerHTML) { box.innerHTML = ''; return; }
      box.innerHTML = `<form id="wef" class="inline" style="margin-top:12px">
        <label>Quantity<input name="qty" type="number" min="0.000001" step="any" value="${w.qty}" required style="width:110px;min-width:90px"></label>
        <label>Due date<input name="due_date" type="date" value="${esc(w.due_date || '')}"></label>
        <label>Notes<input name="notes" value="${esc(w.notes || '')}"></label>
        <button>Save</button><button type="button" class="sec" id="wec">Cancel</button></form>`;
      $('#wec', box).onclick = () => (box.innerHTML = '');
      $('#wef', box).onsubmit = act(async (e) => { await put(`/work-orders/${id}`, formData(e.target)); reload(); }, 'Work order updated');
    };
  }
  const cf = $('#cf');
  if (cf) {
    const submitRun = (endpoint, msg) => act(async () => {
      const d = formData(cf);
      const lot_picks = {};
      cf.querySelectorAll('[data-pick]').forEach((s) => { if (s.value) lot_picks[s.dataset.pick] = s.value; });
      if (Object.keys(lot_picks).length) d.lot_picks = lot_picks;
      await post(`/work-orders/${id}/${endpoint}`, d);
      toast(msg); reload();
    });
    cf.onsubmit = submitRun('complete', 'Work order completed');
    $('#part', cf).onclick = submitRun('produce', 'Production recorded');
  }
}

// ---------- quality ----------
async function viewQuality(el) {
  const [items, wos, insp, ncrs, lots] = await Promise.all([get('/items'), get('/work-orders'), get('/inspections'), get('/ncrs'), get('/lots')]);
  const itemOpts = '<option value="">—</option>' + items.map((i) => `<option value="${i.id}">${esc(i.sku)} – ${esc(i.name)}</option>`).join('');
  const woOpts = '<option value="">—</option>' + wos.map((w) => `<option value="${w.id}">${esc(w.number)} (${esc(w.sku)})</option>`).join('');
  el.innerHTML = `<h1>Quality</h1>
  ${can('quality', 'operator') ? `<div class="card"><h2>Record inspection</h2><form id="fi" class="inline">
    <label>Type<select name="type"><option value="incoming">Incoming</option><option value="in_process">In-process</option><option value="final">Final</option></select></label>
    <label>Work order<select name="wo_id">${woOpts}</select></label><label>Item<select name="item_id">${itemOpts}</select></label>
    <label>Lot<input name="lot" style="width:110px;min-width:90px"></label>
    <label>Result<select name="result"><option value="pass">Pass</option><option value="fail">Fail</option></select></label>
    <label>Measurements<input name="measurements" placeholder="e.g. length 100.2 mm"></label>
    <label>Notes<input name="notes"></label>
    <label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" name="create_ncr" style="min-width:0"> Open NCR if fail</label>
    <button>Record</button></form></div>` : ''}
  <div class="card"><h2>Open a non-conformance (NCR)</h2><form id="fn" class="inline">
    <label>Title<input name="title" required></label>
    <label>Severity<select name="severity"><option>minor</option><option>major</option><option>critical</option></select></label>
    <label>Work order<select name="wo_id">${woOpts}</select></label><label>Item<select name="item_id">${itemOpts}</select></label>
    <label>Description<input name="description" style="min-width:240px"></label><button>Open NCR</button></form></div>
  <div class="card"><h2>NCRs</h2><div class="tablewrap"><table><tr><th>No.</th><th>Title</th><th>Severity</th><th>Status</th><th>Ref</th><th>Corrective action</th><th></th></tr>
  ${ncrs.map((n) => `<tr><td>${esc(n.number)}</td><td>${esc(n.title)}<div class="muted">${esc(n.description)}</div></td><td>${badge(n.severity)}</td><td>${badge(n.status)}</td>
    <td>${esc(n.wo_number || n.sku || '')}</td><td>${esc(n.corrective_action)}</td>
    <td>${n.status === 'open' && can('quality') ? `<button class="sec" data-close="${n.id}">Close</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">No NCRs.</td></tr>'}
  </table></div></div>
  <div class="card"><h2>Lot quality disposition</h2><div class="tablewrap"><table><tr><th>Item</th><th>Lot</th><th>Balance</th><th>Status</th><th></th></tr>${lots.map(l => `<tr><td>${esc(l.sku)}</td><td>${esc(l.lot)}</td><td>${num(l.balance)} ${esc(l.uom)}</td><td>${badge(l.quality_status)}${l.hold_reason && l.quality_status !== 'released' ? ` <span class="muted">${esc(l.hold_reason)}</span>` : ''}</td><td>${l.quality_status === 'on_hold' && can('quality') ? `<button class="sec" data-release="${l.item_id}" data-lot="${esc(l.lot)}">Release after re-inspection</button> <button class="danger" data-reject="${l.item_id}" data-lot="${esc(l.lot)}">Reject${l.balance > 0 ? ' &amp; scrap' : ''}</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5">No lots</td></tr>'}</table></div></div>
  <div class="card"><h2>Inspections</h2><div class="tablewrap"><table><tr><th>When</th><th>Type</th><th>Ref</th><th>Lot</th><th>Result</th><th>Measurements / notes</th><th>By</th></tr>
  ${insp.map((i) => `<tr><td>${dt(i.created_at)}</td><td>${esc(i.type)}</td><td>${esc(i.wo_number || i.sku || '')}</td><td>${esc(i.lot)}</td><td>${badge(i.result)}</td><td>${esc([i.measurements, i.notes].filter(Boolean).join(' · '))}</td><td>${esc(i.inspector)}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">No inspections yet.</td></tr>'}
  </table></div></div>`;
  const fi = $('#fi');
  if (fi) {
    let autoLot = '';
    const woSel = $('[name=wo_id]', fi), itemSel = $('[name=item_id]', fi), lotIn = $('[name=lot]', fi);
    woSel.onchange = () => {
      const w = wos.find((x) => String(x.id) === woSel.value);
      if (w) {
        itemSel.value = String(w.item_id);
        if (!lotIn.value || lotIn.value === autoLot) { autoLot = w.lot || ''; lotIn.value = autoLot; }
      } else if (lotIn.value === autoLot) { autoLot = ''; lotIn.value = ''; }
    };
    fi.onsubmit = act(async (e) => {
      const d = formData(e.target); d.create_ncr = !!e.target.elements.namedItem('create_ncr').checked;
      const r = await post('/inspections', d); if (r.ncr) toast(r.ncr.number + ' opened'); viewQuality(el);
    }, 'Inspection recorded');
  }
  $('#fn').onsubmit = act(async (e) => { await post('/ncrs', formData(e.target)); viewQuality(el); }, 'NCR opened');
  el.querySelectorAll('[data-release]').forEach((b) => (b.onclick = act(async () => { await post(`/lots/${b.dataset.release}/${encodeURIComponent(b.dataset.lot)}/release`, {}); viewQuality(el); }, 'Lot released')));
  el.querySelectorAll('[data-reject]').forEach((b) => (b.onclick = act(async () => {
    const reason = prompt(`Reject lot ${b.dataset.lot}. Its remaining stock will be scrapped. Reason:`); if (!reason) return;
    const r = await post(`/lots/${b.dataset.reject}/${encodeURIComponent(b.dataset.lot)}/reject`, { reason, scrap: true });
    toast(`Lot rejected, ${num(r.scrapped)} scrapped`); viewQuality(el);
  })));
  el.querySelectorAll('[data-close]').forEach((b) => (b.onclick = act(async () => {
    const ca = prompt('Corrective action taken:'); if (!ca) return;
    await post(`/ncrs/${b.dataset.close}/close`, { corrective_action: ca }); viewQuality(el);
  }, 'NCR closed')));
}

// ---------- traceability ----------
const traceLink = (itemId, lot, text) => `<a href="#/trace/${itemId}/${encodeURIComponent(lot ?? '')}">${esc(text)}</a>`;
const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
const lotLabel = (n) => `${esc(n.item.sku)} · ${n.lot ? 'lot ' + esc(n.lot) : '<i>no lot recorded</i>'}`;
const lotLinkHtml = (n) => `<a href="#/trace/${n.item.id}/${encodeURIComponent(n.lot ?? '')}">${lotLabel(n)}</a>`;

function nodeFacts(n) {
  const rec = n.receipts.map((r) => `received ${num(r.qty)} on ${dt(r.created_at)}${r.po_number ? ` from ${esc(r.supplier_name || '')} (${esc(r.po_number)})` : ''}${r.note ? ' (' + esc(r.note) + ')' : ''}`);
  const ships = (n.issues || []).filter((i) => i.shipment_number).map((i) => `shipped ${num(i.qty)} to ${esc(i.customer_name || '')} (${esc(i.shipment_number)})`);
  const insp = n.inspections.map((i) => `${esc(i.type.replace('_', '-'))} inspection ${badge(i.result)}`);
  return `<div class="muted">${num(n.balance)} ${esc(n.item.uom)} on hand${n.issued_total ? ` · ${num(n.issued_total)} issued out` : ''}${rec.length ? ' · ' + rec.join('; ') : ''}${ships.length ? ' · ' + ships.join('; ') : ''}</div>${insp.length ? `<div>${insp.join(' ')}</div>` : ''}`;
}
const woChip = (w) => `<a href="#/wo/${w.id}">${esc(w.number)}</a> ${badge(w.status)}`;

// forward tree: where did this lot go?
function fwdHtml(n, label = '') {
  const uses = n.used_in.map((u) => `<li>used ${num(u.qty)} in ${woChip(u.wo)}${u.outputs.length
    ? `<ul class="tree">${u.outputs.map((o) => fwdHtml(o, `made ${num(o.qty)} → `)).join('')}</ul>`
    : ' <span class="muted">(no good output)</span>'}</li>`).join('');
  return `<li>${label}${lotLinkHtml(n)}${nodeFacts(n)}${uses ? `<ul class="tree">${uses}</ul>` : ''}</li>`;
}
// backward tree: where did this lot come from?
function backHtml(n, label = '') {
  const made = n.produced_by.map((p) => `<li>made ${num(p.qty)} by ${woChip(p.wo)}${p.inspections.length ? ' · ' + p.inspections.map((i) => `${esc(i.type.replace('_', '-'))} ${badge(i.result)}`).join(' ') : ''}
    <ul class="tree">${p.inputs.map((i) => backHtml(i, `consumed ${num(i.qty)} of `)).join('') || '<li class="muted">no materials consumed</li>'}</ul></li>`).join('');
  return `<li>${label}${lotLinkHtml(n)}${nodeFacts(n)}${made ? `<ul class="tree">${made}</ul>` : ''}</li>`;
}

// flat list of every downstream lot, for a recall report
function flattenForward(n, rows = []) {
  for (const u of n.used_in) for (const o of u.outputs) {
    const shippedTo = (o.issues || []).filter((i) => i.shipment_number).map((i) => `${i.customer_name} (${i.shipment_number}: ${i.qty})`).join('; ');
    rows.push([n.item.sku, n.lot ?? '', u.wo.number, u.qty, o.item.sku, o.lot ?? '', o.qty, o.balance, o.issued_total, shippedTo]);
    flattenForward(o, rows);
  }
  return rows;
}
function downloadCsv(name, header, rows) {
  const cell = (v) => {
    if (v == null) return '""';
    let s = String(v);
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function viewTrace(el, itemId, lotArg) {
  const items = await get('/items');
  const lotVal = lotArg === undefined ? '' : dec(lotArg);
  const form = `<div class="card"><h2>Trace a lot</h2><form id="tf" class="inline">
    <label>Item<select name="item_id">${items.map((i) => `<option value="${i.id}" ${String(i.id) === itemId ? 'selected' : ''}>${esc(i.sku)} – ${esc(i.name)}</option>`).join('')}</select></label>
    <label>Lot<input name="lot" value="${esc(lotVal)}" placeholder="blank = stock with no lot"></label><button>Trace</button></form></div>`;
  const wire = () => { $('#tf', el).onsubmit = (e) => { e.preventDefault(); const d = formData(e.target); location.hash = `#/trace/${d.item_id}/${encodeURIComponent(d.lot.trim())}`; }; };

  if (lotArg === undefined || !itemId) {
    const lots = await get('/lots');
    el.innerHTML = `<h1>Traceability</h1>${form}
    <div class="card"><h2>Lots on file</h2><p class="muted">Receive materials with a lot number and every work order will record which lots it consumed (oldest first) and which lot it produced.</p>
    <div class="tablewrap"><table><tr><th>Item</th><th>Lot</th><th class="right">On hand</th><th>First seen</th><th></th></tr>
    ${lots.map((l) => `<tr><td>${esc(l.sku)} – ${esc(l.name)}</td><td>${esc(l.lot)}</td><td class="right">${num(l.balance)} ${esc(l.uom)}</td><td>${dt(l.first_seen)}</td><td>${traceLink(l.item_id, l.lot, 'Trace →')}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No lots yet. Receive stock with a lot number to get started.</td></tr>'}
    </table></div></div>`;
    return wire();
  }

  let t;
  try { t = await get(`/trace?item_id=${encodeURIComponent(itemId)}&lot=${encodeURIComponent(lotVal)}`); }
  catch (err) { el.innerHTML = `<h1>Traceability</h1>${form}<div class="card neg">${esc(err.message)}</div>`; return wire(); }
  const rows = flattenForward(t.forward);
  el.innerHTML = `<h1>Traceability</h1>${form}
  <div class="card"><h2>${lotLabel(t.forward)}</h2>${nodeFacts(t.forward)}</div>
  <div class="card"><div class="top"><h2>Where it came from</h2></div>
    <ul class="tree root">${backHtml(t.backward)}</ul></div>
  <div class="card"><div class="top"><h2>Where it went (recall list)</h2>
    ${rows.length ? '<button class="sec" id="csv">Download recall CSV</button>' : ''}</div>
    <ul class="tree root">${fwdHtml(t.forward)}</ul>
    ${rows.length ? `<p class="muted">${rows.length} downstream lot${rows.length === 1 ? '' : 's'} affected. "Issued out" shows what has already left stock, so you know what may need to be recalled.</p>` : ''}</div>`;
  wire();
  const c = $('#csv', el);
  if (c) c.onclick = () => downloadCsv(`recall-${t.forward.item.sku}-${lotVal || 'nolot'}.csv`,
    ['Source SKU', 'Source lot', 'Work order', 'Qty used', 'Output SKU', 'Output lot', 'Qty produced', 'Still on hand', 'Issued out', 'Shipped to'], rows);
}

// ---------- import / export ----------
const IMPORT_DEFS = [
  { kind: 'items', title: '1. Items', header: ['sku', 'name', 'uom', 'type', 'reorder_point', 'active'],
    desc: 'One row per item. New SKUs are created; existing SKUs are updated (blank cells keep the current value).',
    cols: 'sku and name are required · uom, type (raw / wip / finished), reorder_point, active (yes/no)',
    example: [['STEEL-A1', 'Steel plate 5mm', 'kg', 'raw', '50', 'yes'], ['WIDGET', 'Widget', 'pcs', 'finished', '0', 'yes']] },
  { kind: 'bom', title: '2. Bills of materials', header: ['parent_sku', 'component_sku', 'qty'],
    desc: 'One row per component. The rows for a parent item replace its current BOM. Import the items first.',
    cols: 'parent_sku, component_sku, qty (needed per 1 unit of the parent), all required',
    example: [['WIDGET', 'STEEL-A1', '2']] },
  { kind: 'stock', title: '3. Opening stock', header: ['sku', 'lot', 'qty', 'note'],
    desc: 'Each row records a receipt, so balances start from these numbers. Give each batch a lot number so it can be traced.',
    cols: 'sku and qty (positive) are required · lot, note',
    example: [['STEEL-A1', 'STEEL-A1-2026-01', '120', 'Opening stock']] },
];
const EXPORT_DEFS = [['items', 'Items'], ['bom', 'Bills of materials'], ['stock', 'Stock by lot'], ['movements', 'Stock movements'],
  ['work-orders', 'Work orders'], ['inspections', 'Inspections'], ['ncrs', 'NCRs'], ['audit', 'Audit log', true]];

async function exportCsv(kind) {
  const res = await fetch('/api/export/' + kind, { headers: { Authorization: 'Bearer ' + state.token } });
  if (!res.ok) { let m = 'Export failed'; try { m = (await res.json()).error || m; } catch {} throw new Error(m); }
  const blob = await res.blob();
  const name = ((res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/) || [])[1] || kind + '.csv';
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function importPreviewHtml(r) {
  const sum = Object.entries(r.summary).map(([k, v]) => `${esc(k.replace(/_/g, ' '))}: <b>${esc(v)}</b>`).join(' · ');
  if (!r.error_count) return `<p class="pos">All ${r.rows} row${r.rows === 1 ? '' : 's'} look good. ${sum}. Click <b>Import</b> to save them.</p>`;
  return `<p class="neg">${r.error_count} row${r.error_count === 1 ? ' has' : 's have'} problems. Nothing will be imported until they are fixed.</p>
    <div class="tablewrap"><table><tr><th>Row</th><th>Problem</th></tr>${r.errors.map((e) => `<tr><td>${e.row}</td><td>${esc(e.message)}</td></tr>`).join('')}</table></div>
    ${r.error_count > r.errors.length ? `<p class="muted">…and ${r.error_count - r.errors.length} more.</p>` : ''}
    <p class="muted">Row numbers match your spreadsheet (row 1 is the header). Fix the file and choose it again.</p>`;
}

async function viewData(el) {
  const importCards = IMPORT_DEFS.map((d) => `<div class="card" id="imp-${d.kind}"><div class="top"><h2>${d.title}</h2>
    <button class="sec" data-tpl="${d.kind}">Download template</button></div>
    <p>${esc(d.desc)}</p><p class="muted">Columns: ${esc(d.cols)}</p>
    <div class="row"><label>CSV file<input type="file" accept=".csv,text/csv"></label><button data-go disabled>Import</button></div>
    <div class="res" style="margin-top:10px"></div></div>`).join('');
  el.innerHTML = `<h1>Import / Export</h1>
  ${can('planner') ? `<p class="muted">Import in this order: items, then bills of materials, then opening stock. Each file is checked first and nothing is saved until you click Import. If any row has a problem, nothing is imported.</p>${importCards}`
    : '<p class="muted">Importing needs the planner or admin role.</p>'}
  <div class="card"><h2>Export</h2><p class="muted">Download your data as CSV files that open in Excel.</p>
    <div class="row">${EXPORT_DEFS.filter((x) => !x[2] || state.user.role === 'admin').map(([k, t]) => `<button class="sec" data-exp="${k}">${esc(t)}</button>`).join('')}</div></div>`;

  el.querySelectorAll('[data-exp]').forEach((b) => (b.onclick = act(() => exportCsv(b.dataset.exp))));
  if (!can('planner')) return;
  IMPORT_DEFS.forEach((d) => {
    const card = $('#imp-' + d.kind, el), res = $('.res', card), go = $('[data-go]', card), file = $('input[type=file]', card);
    let csv = null;
    $('[data-tpl]', card).onclick = () => downloadCsv(d.kind + '-template.csv', d.header, d.example);
    file.onchange = act(async () => {
      csv = null; go.disabled = true; res.innerHTML = '';
      const f = file.files[0]; if (!f) return;
      if (f.size > 1.5 * 1024 * 1024) { res.innerHTML = '<p class="neg">File is too large (max 1.5 MB or 5,000 rows).</p>'; return; }
      const text = await f.text();
      let r; try { r = await post('/import/' + d.kind, { csv: text, commit: false }); }
      catch (err) { res.innerHTML = `<p class="neg">${esc(err.message)}</p>`; return; }
      res.innerHTML = importPreviewHtml(r);
      if (!r.error_count) { csv = text; go.disabled = false; }
    });
    go.onclick = act(async () => {
      if (!csv) return;
      go.disabled = true;
      const r = await post('/import/' + d.kind, { csv, commit: true });
      if (!r.committed) { res.innerHTML = importPreviewHtml(r); throw new Error('Nothing was imported. Fix the rows listed and try again'); }
      res.innerHTML = `<p class="pos">Imported ${r.rows} row${r.rows === 1 ? '' : 's'}: ${Object.entries(r.summary).map(([k, v]) => `${esc(k.replace(/_/g, ' '))} ${esc(v)}`).join(', ')}.</p>`;
      csv = null; file.value = '';
    }, 'Import complete');
  });
}

// ---------- team & audit (admin) ----------
async function viewTeam(el) {
  const users = await get('/users');
  el.innerHTML = `<h1>Team</h1><div class="card"><h2>Add user</h2><form id="f" class="inline">
    <label>Name<input name="name" required></label><label>Email<input name="email" type="email" required></label>
    <label>Role<select name="role"><option value="planner">Planner</option><option value="operator">Operator</option><option value="quality">Quality</option><option value="admin">Admin</option></select></label>
    <label>Temp password<input name="password" type="password" minlength="8" required></label><button>Add</button></form>
    <p class="muted">Planner: items, BOMs, work orders, stock · Operator: run work orders, stock, inspections · Quality: inspections and NCRs.</p></div>
  <div class="card"><table><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th></th></tr>
  ${users.map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${u.id === state.user.id ? esc(u.role) : `<select data-role="${u.id}">${['admin', 'planner', 'operator', 'quality'].map((r) => `<option ${r === u.role ? 'selected' : ''}>${r}</option>`).join('')}</select>`}</td>
    <td>${u.active ? 'Active' : '<span class="muted">Disabled</span>'}</td>
    <td>${u.id === state.user.id ? '' : `<button class="sec" data-tog="${u.id}" data-act="${u.active ? 0 : 1}">${u.active ? 'Disable' : 'Enable'}</button>`}</td></tr>`).join('')}</table></div>`;
  $('#f').onsubmit = act(async (e) => { await post('/users', formData(e.target)); viewTeam(el); }, 'User added');
  el.querySelectorAll('[data-role]').forEach((s) => (s.onchange = act(async () => { await put('/users/' + s.dataset.role, { role: s.value }); }, 'Role updated')));
  el.querySelectorAll('[data-tog]').forEach((b) => (b.onclick = act(async () => { await put('/users/' + b.dataset.tog, { active: b.dataset.act === '1' }); viewTeam(el); })));
}

async function viewAudit(el, _, __, pg = { q: '', page: 0 }) {
  const { rows, hasMore } = await fetchPage('/audit', { q: pg.q }, pg.page);
  el.innerHTML = `<h1>Audit log</h1><div class="card">${pagerHtml(pg.q, pg.page, hasMore, 'Search entity, action or user…')}<div class="tablewrap"><table><tr><th>When</th><th>User</th><th>Entity</th><th>Action</th><th>Detail</th></tr>
  ${rows.map((r) => `<tr><td>${dt(r.created_at)}</td><td>${esc(r.user_name)}</td><td>${esc(r.entity)} #${r.entity_id ?? ''}</td><td>${esc(r.action)}</td><td class="muted" style="word-break:break-all">${esc(r.detail)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No audit entries found.</td></tr>'}</table></div></div>`;
  wirePager(el, pg, () => viewAudit(el, null, null, pg));
}

// ---------- purchasing (suppliers & POs) ----------
async function viewPurchasing(el, arg, _, pg = { q: '', status: '', page: 0 }) {
  if (arg) return viewPODetail(el, arg);
  const [suppliers, items, { rows: pos, hasMore }] = await Promise.all([
    get('/suppliers?limit=500'), get('/items?limit=1000'), fetchPage('/purchase-orders', { q: pg.q, status: pg.status }, pg.page),
  ]);
  const activeSups = suppliers.filter((s) => s.active), activeItems = items.filter((i) => i.active);
  const stOpts = ['', 'draft', 'ordered', 'partial', 'received', 'cancelled'].map((s) => `<option value="${s}" ${s === pg.status ? 'selected' : ''}>${s || 'All statuses'}</option>`).join('');
  el.innerHTML = `<h1>Purchasing</h1>
  ${can('planner') ? `<div class="card"><h2>New purchase order</h2><form id="fpo">
    <div class="row">
      <label>Supplier<select name="supplier_id" required>${activeSups.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label>
      <label>Expected date<input name="expected_date" type="date"></label>
      <label>Notes<input name="notes"></label>
    </div>
    <div id="polines" style="margin-top:10px"></div>
    <div class="row" style="margin-top:8px"><button type="button" class="sec" id="addpol">+ Add line</button><button ${activeSups.length && activeItems.length ? '' : 'disabled'}>Create PO</button></div>
    ${activeSups.length ? '' : '<p class="muted">Add a supplier below first.</p>'}</form></div>` : ''}
  <div class="card"><h2>Purchase orders</h2>${pagerHtml(pg.q, pg.page, hasMore, 'Search PO# or supplier…', `<select name="status">${stOpts}</select>`)}
    <div class="tablewrap"><table><tr><th>Number</th><th>Supplier</th><th>Status</th><th>Expected</th><th class="right">Lines</th><th class="right">Total</th></tr>
    ${pos.map((p) => `<tr class="click" data-id="${p.id}"><td><b>${esc(p.number)}</b></td><td>${esc(p.supplier_name)}</td><td>${badge(p.status)}</td><td>${esc(p.expected_date)}</td><td class="right">${p.line_count}</td><td class="right">${num(p.total_cost)}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No purchase orders found.</td></tr>'}
    </table></div></div>
  <div class="card"><h2>Suppliers</h2>
    ${can('planner') ? `<form id="fsup" class="inline" style="margin-bottom:12px">
      <label>Name<input name="name" required></label><label>Code<input name="code" style="width:100px;min-width:80px"></label>
      <label>Email<input name="email" type="email"></label><label>Phone<input name="phone"></label><button>Add supplier</button></form>` : ''}
    <div class="tablewrap"><table><tr><th>Name</th><th>Code</th><th>Email</th><th>Phone</th><th>Status</th><th></th></tr>
    ${suppliers.map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(s.code)}</td><td>${esc(s.email)}</td><td>${esc(s.phone)}</td>
      <td>${s.active ? 'Active' : '<span class="muted">Inactive</span>'}</td>
      <td>${can('planner') ? `<button class="sec" data-stog="${s.id}" data-act="${s.active ? 0 : 1}">${s.active ? 'Disable' : 'Enable'}</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No suppliers yet.</td></tr>'}
    </table></div></div>`;
  wirePager(el, pg, () => viewPurchasing(el, null, null, pg));
  el.querySelectorAll('tr.click').forEach((r) => (r.onclick = () => (location.hash = '#/po/' + r.dataset.id)));
  const pol = $('#polines');
  if (pol) {
    const lineHtml = () => `<div class="row" style="margin-bottom:6px">
      <label>Item<select name="i">${activeItems.map((i) => `<option value="${i.id}">${esc(i.sku)} – ${esc(i.name)}</option>`).join('')}</select></label>
      <label>Qty<input name="q" type="number" min="0.000001" step="any" value="1" required style="width:100px;min-width:80px"></label>
      <label>Unit cost<input name="c" type="number" min="0" step="any" value="0" style="width:100px;min-width:80px"></label>
      <button type="button" class="danger" data-rm>Remove</button></div>`;
    const wireRm = () => pol.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => b.parentElement.remove()));
    if (activeItems.length) { pol.innerHTML = lineHtml(); wireRm(); }
    $('#addpol').onclick = () => { if (!activeItems.length) return toast('Add items first', true); pol.insertAdjacentHTML('beforeend', lineHtml()); wireRm(); };
    $('#fpo').onsubmit = act(async (e) => {
      const d = formData(e.target);
      const lines = [...pol.children].map((r) => ({ item_id: Number($('[name=i]', r).value), qty: Number($('[name=q]', r).value), unit_cost: Number($('[name=c]', r).value || 0) }));
      const r = await post('/purchase-orders', { supplier_id: Number(d.supplier_id), expected_date: d.expected_date, notes: d.notes, lines });
      toast(r.number + ' created'); location.hash = '#/po/' + r.id;
    });
  }
  const fsup = $('#fsup');
  if (fsup) fsup.onsubmit = act(async (e) => { await post('/suppliers', formData(e.target)); viewPurchasing(el, null, null, pg); }, 'Supplier added');
  el.querySelectorAll('[data-stog]').forEach((b) => (b.onclick = act(async () => { await put('/suppliers/' + b.dataset.stog, { active: b.dataset.act === '1' }); viewPurchasing(el, null, null, pg); })));
}

async function viewPODetail(el, id) {
  const po = await get('/purchase-orders/' + id);
  const reload = () => viewPODetail(el, id);
  const openLines = po.lines.filter((l) => l.received_qty < l.qty - 1e-9);
  el.innerHTML = `<div class="top"><h1>${esc(po.number)} ${badge(po.status)}</h1><a href="#/po">← All purchase orders</a></div>
  <div class="card"><p>Supplier: <b>${esc(po.supplier.name)}</b>${po.expected_date ? ' · Expected ' + esc(po.expected_date) : ''}</p>
    ${po.notes ? `<p class="muted">${esc(po.notes)}</p>` : ''}
    <div class="row">
      ${po.status === 'draft' && can('planner') ? '<button data-pa="order">Place order</button>' : ''}
      ${['draft', 'ordered'].includes(po.status) && can('planner') ? '<button class="danger" data-pa="cancel">Cancel</button>' : ''}
    </div></div>
  <div class="card"><h2>Lines</h2><div class="tablewrap"><table><tr><th>Item</th><th class="right">Ordered</th><th class="right">Received</th><th class="right">Remaining</th><th class="right">Unit cost</th></tr>
    ${po.lines.map((l) => `<tr><td>${esc(l.sku)} – ${esc(l.name)}</td><td class="right">${num(l.qty)} ${esc(l.uom)}</td><td class="right">${num(l.received_qty)}</td>
      <td class="right">${num(Math.max(0, l.qty - l.received_qty))}</td><td class="right">${num(l.unit_cost)}</td></tr>`).join('')}</table></div></div>
  ${['ordered', 'partial'].includes(po.status) && openLines.length && can('planner', 'operator') ? `<div class="card"><h2>Receive goods</h2><form id="rf">
    ${openLines.map((l) => `<div class="row" style="margin-bottom:8px" data-line="${l.id}">
      <div style="min-width:170px"><b>${esc(l.sku)}</b> <span class="muted">(${num(l.qty - l.received_qty)} ${esc(l.uom)} left)</span></div>
      <label>Receive qty<input name="qty" type="number" min="0" max="${l.qty - l.received_qty}" step="any" value="${l.qty - l.received_qty}" style="width:110px;min-width:90px"></label>
      <label>Lot<input name="lot" placeholder="Supplier batch/lot" style="width:160px;min-width:100px"></label></div>`).join('')}
    <button>Record receipt</button></form></div>` : ''}
  ${po.receipts.length ? `<div class="card"><h2>Receipts</h2><div class="tablewrap"><table><tr><th>When</th><th>Item</th><th class="right">Qty</th><th>Lot</th><th>By</th></tr>
    ${po.receipts.map((r) => `<tr><td>${dt(r.created_at)}</td><td>${esc(r.sku)}</td><td class="right pos">+${num(r.qty)}</td><td>${r.lot ? traceLink(r.item_id, r.lot, r.lot) : ''}</td><td>${esc(r.user_name)}</td></tr>`).join('')}</table></div></div>` : ''}`;
  el.querySelectorAll('[data-pa]').forEach((b) => (b.onclick = act(async () => {
    if (b.dataset.pa === 'cancel' && !confirm('Cancel this purchase order?')) return;
    await post(`/purchase-orders/${id}/${b.dataset.pa}`); reload();
  }, 'Updated')));
  const rf = $('#rf');
  if (rf) rf.onsubmit = act(async () => {
    const lines = [...rf.querySelectorAll('[data-line]')].map((row) => ({
      line_id: Number(row.dataset.line), qty: Number($('[name=qty]', row).value || 0), lot: $('[name=lot]', row).value.trim(),
    })).filter((l) => l.qty > 0);
    if (!lines.length) throw new Error('Enter at least one quantity to receive');
    await post(`/purchase-orders/${id}/receive`, { lines }); reload();
  }, 'Goods received');
}

// ---------- customers & shipments ----------
async function viewShipments(el, arg, _, pg = { q: '', status: '', page: 0 }) {
  if (arg) return viewShipmentDetail(el, arg);
  const [customers, items, { rows: ships, hasMore }] = await Promise.all([
    get('/customers?limit=500'), get('/items?limit=1000'), fetchPage('/shipments', { q: pg.q, status: pg.status }, pg.page),
  ]);
  const activeCusts = customers.filter((c) => c.active), activeItems = items.filter((i) => i.active);
  const stOpts = ['', 'draft', 'shipped', 'cancelled'].map((s) => `<option value="${s}" ${s === pg.status ? 'selected' : ''}>${s || 'All statuses'}</option>`).join('');
  el.innerHTML = `<h1>Shipments</h1>
  ${can('planner') ? `<div class="card"><h2>New shipment</h2><form id="fsh">
    <div class="row">
      <label>Customer<select name="customer_id" required>${activeCusts.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>
      <label>Ship date<input name="ship_date" type="date"></label>
      <label>Tracking<input name="tracking"></label>
      <label>Notes<input name="notes"></label>
    </div>
    <div id="shlines" style="margin-top:10px"></div>
    <div class="row" style="margin-top:8px"><button type="button" class="sec" id="addshl">+ Add line</button><button ${activeCusts.length && activeItems.length ? '' : 'disabled'}>Create shipment</button></div>
    ${activeCusts.length ? '' : '<p class="muted">Add a customer below first.</p>'}</form></div>` : ''}
  <div class="card"><h2>Shipments</h2>${pagerHtml(pg.q, pg.page, hasMore, 'Search SHP#, customer or tracking…', `<select name="status">${stOpts}</select>`)}
    <div class="tablewrap"><table><tr><th>Number</th><th>Customer</th><th>Status</th><th>Ship date</th><th>Tracking</th><th class="right">Lines</th></tr>
    ${ships.map((s) => `<tr class="click" data-id="${s.id}"><td><b>${esc(s.number)}</b></td><td>${esc(s.customer_name)}</td><td>${badge(s.status)}</td><td>${esc(s.ship_date)}</td><td>${esc(s.tracking)}</td><td class="right">${s.line_count}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No shipments found.</td></tr>'}
    </table></div></div>
  <div class="card"><h2>Customers</h2>
    ${can('planner') ? `<form id="fcust" class="inline" style="margin-bottom:12px">
      <label>Name<input name="name" required></label><label>Code<input name="code" style="width:100px;min-width:80px"></label>
      <label>Email<input name="email" type="email"></label><label>Phone<input name="phone"></label>
      <label>Address<input name="address"></label><button>Add customer</button></form>` : ''}
    <div class="tablewrap"><table><tr><th>Name</th><th>Code</th><th>Email</th><th>Phone</th><th>Status</th><th></th></tr>
    ${customers.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.code)}</td><td>${esc(c.email)}</td><td>${esc(c.phone)}</td>
      <td>${c.active ? 'Active' : '<span class="muted">Inactive</span>'}</td>
      <td>${can('planner') ? `<button class="sec" data-ctog="${c.id}" data-act="${c.active ? 0 : 1}">${c.active ? 'Disable' : 'Enable'}</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No customers yet.</td></tr>'}
    </table></div></div>`;
  wirePager(el, pg, () => viewShipments(el, null, null, pg));
  el.querySelectorAll('tr.click').forEach((r) => (r.onclick = () => (location.hash = '#/ship/' + r.dataset.id)));
  const shl = $('#shlines');
  if (shl) {
    const lineHtml = () => `<div class="row" style="margin-bottom:6px">
      <label>Item<select name="i">${activeItems.map((i) => `<option value="${i.id}">${esc(i.sku)} – ${esc(i.name)}</option>`).join('')}</select></label>
      <label>Qty<input name="q" type="number" min="0.000001" step="any" value="1" required style="width:100px;min-width:80px"></label>
      <label>Lot (blank = FIFO)<input name="l" style="width:140px;min-width:90px"></label>
      <button type="button" class="danger" data-rm>Remove</button></div>`;
    const wireRm = () => shl.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => b.parentElement.remove()));
    if (activeItems.length) { shl.innerHTML = lineHtml(); wireRm(); }
    $('#addshl').onclick = () => { if (!activeItems.length) return toast('Add items first', true); shl.insertAdjacentHTML('beforeend', lineHtml()); wireRm(); };
    $('#fsh').onsubmit = act(async (e) => {
      const d = formData(e.target);
      const lines = [...shl.children].map((r) => ({ item_id: Number($('[name=i]', r).value), qty: Number($('[name=q]', r).value), lot: $('[name=l]', r).value.trim() || null }));
      const r = await post('/shipments', { customer_id: Number(d.customer_id), ship_date: d.ship_date, tracking: d.tracking, notes: d.notes, lines });
      toast(r.number + ' created'); location.hash = '#/ship/' + r.id;
    });
  }
  const fcust = $('#fcust');
  if (fcust) fcust.onsubmit = act(async (e) => { await post('/customers', formData(e.target)); viewShipments(el, null, null, pg); }, 'Customer added');
  el.querySelectorAll('[data-ctog]').forEach((b) => (b.onclick = act(async () => { await put('/customers/' + b.dataset.ctog, { active: b.dataset.act === '1' }); viewShipments(el, null, null, pg); })));
}

async function viewShipmentDetail(el, id) {
  const sh = await get('/shipments/' + id);
  const reload = () => viewShipmentDetail(el, id);
  el.innerHTML = `<div class="top"><h1>${esc(sh.number)} ${badge(sh.status)}</h1><a href="#/ship">← All shipments</a></div>
  <div class="card"><p>Customer: <b>${esc(sh.customer.name)}</b>${sh.ship_date ? ' · Ship date ' + esc(sh.ship_date) : ''}${sh.tracking ? ' · Tracking <code>' + esc(sh.tracking) + '</code>' : ''}</p>
    ${sh.notes ? `<p class="muted">${esc(sh.notes)}</p>` : ''}
    <div class="row">
      ${sh.status === 'draft' && can('planner', 'operator') ? '<button data-sa="ship">Ship &amp; deduct stock</button>' : ''}
      ${sh.status === 'draft' && can('planner') ? '<button class="danger" data-sa="cancel">Cancel</button>' : ''}
    </div></div>
  <div class="card"><h2>Lines</h2><div class="tablewrap"><table><tr><th>Item</th><th class="right">Qty</th><th>Lot</th></tr>
    ${sh.lines.map((l) => `<tr><td>${esc(l.sku)} – ${esc(l.name)}</td><td class="right">${num(l.qty)} ${esc(l.uom)}</td><td>${esc(l.lot) || '<span class="muted">Auto (FIFO)</span>'}</td></tr>`).join('')}</table></div></div>
  ${sh.movements.length ? `<div class="card"><h2>Shipped lots (traceability)</h2><div class="tablewrap"><table><tr><th>When</th><th>Item</th><th class="right">Qty</th><th>Lot</th><th>By</th></tr>
    ${sh.movements.map((m) => `<tr><td>${dt(m.created_at)}</td><td>${esc(m.sku)}</td><td class="right">${num(m.qty)}</td><td>${m.lot ? traceLink(m.item_id, m.lot, m.lot) : '<span class="muted">(no lot)</span>'}</td><td>${esc(m.user_name)}</td></tr>`).join('')}</table></div></div>` : ''}`;
  el.querySelectorAll('[data-sa]').forEach((b) => (b.onclick = act(async () => {
    if (b.dataset.sa === 'cancel' && !confirm('Cancel this shipment?')) return;
    await post(`/shipments/${id}/${b.dataset.sa}`); reload();
  }, b.dataset.sa === 'ship' ? 'Shipment dispatched' : 'Cancelled')));
}

function viewAccount(el) {
  el.innerHTML = `<h1>Account</h1><div class="card" style="max-width:420px"><h2>Change password</h2><form id="pf">
    <label>Current password<input name="current_password" type="password" required autocomplete="current-password"></label>
    <label style="margin-top:10px">New password (min 8 chars)<input name="new_password" type="password" minlength="8" required autocomplete="new-password"></label>
    <button style="margin-top:12px">Update password</button></form></div>`;
  $('#pf').onsubmit = act(async (e) => { await post('/auth/change-password', formData(e.target)); e.target.reset(); }, 'Password updated');
}

render();
