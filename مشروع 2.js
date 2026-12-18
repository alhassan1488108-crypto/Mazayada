(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n).toLocaleString('ar-SA') + ' ر.س';
const icon = c => '<svg viewBox="0 0 64 64" aria-hidden="true">' + (ICONS[c] || ICONS['أخرى']) + '</svg>';

let fees = { p: 0, v: 15 };
let me = null, items = new Map(), sel = null, bids = [], filter = 'الكل', offset = 0, ws = null, retry = 0, inputFor = null, imgIdx = 0;
const now = () => Date.now() + offset;
const who = uid => (me && uid === me.id) ? 'أنت' : 'مزايد ' + uid;
const minBid = i => i.leaderId ? i.currentPrice + i.minIncrement : i.startPrice;
const ended = i => i.status !== 'active' || i.endsAt <= now();


/* ---------- خادم تجريبي داخل المتصفح (localStorage) ---------- */
const KEY = 'mazayada-demo-v1';
const CATEGORIES = ['سيارات', 'عقارات', 'مجوهرات', 'ساعات', 'فنون', 'مخطوطات', 'أسلحة', 'أخرى'];
let S = null;
function seed() {
  const M = 60000, H = 3600000, t = Date.now();
  const rows = [
    ['ساعة جيب ذهبية – 1924', 'ساعات', 'ذهب عيار 18، حركة ميكانيكية أصلية، مع علبتها الخشبية وشهادة المنشأ.', 48000, 1000, 20 * M],
    ['لوحة «قافلة عند الغروب»', 'فنون', 'زيت على قماش، توقيع الفنان في الزاوية السفلية، إطار مذهّب أصلي.', 125000, 5000, 2 * H],
    ['ألماسة وردية 3.2 قيراط', 'مجوهرات', 'قصّة وسادة، نقاء VS1، مع تقرير فحص معتمد من مختبر دولي.', 640000, 20000, 5 * H],
    ['سيارة كلاسيكية – 1965', 'سيارات', 'مرمّمة بالكامل، بمحركها الأصلي، ومعها سجل صيانة كامل.', 310000, 10000, 9 * H],
    ['مخطوطة في علم الفلك', 'مخطوطات', 'نسخة من القرن الحادي عشر الهجري، خط نسخ، رسوم توضيحية ملوّنة.', 92000, 2000, 1 * H],
    ['خنجر فضي قديم', 'أسلحة', 'فضة مطروقة بنقوش يدوية، غمد من الجلد الأصلي، عمره أكثر من مئة عام.', 36000, 1000, 4 * H],
    ['فيلا سكنية – الرياض (عرض تجريبي)', 'عقارات', 'بيانات تجريبية للعرض فقط: مساحة 400 م²، دوران وملحق.', 1800000, 25000, 24 * H]
  ];
  const s = { items: [], bids: {}, users: [], session: null, nextUid: 1 };
  rows.forEach(([title, category, description, p, inc, dur], k) => {
    s.items.push({ id: k + 1, title, category, description, startPrice: p, currentPrice: p, minIncrement: inc, endsAt: t + dur, status: 'active', leaderId: null, bidCount: 0, images: [] });
    s.bids[k + 1] = [];
  });
  [[2, 101, 1], [3, 102, 2], [4, 103, 1]].forEach(([id, uid, n]) => { for (let x = 0; x < n; x++) addBid(s, id, uid, null); });
  return s;
}
function addBid(s, id, uid, amount) {
  const it = s.items.find(i => i.id === id);
  const amt = amount || (it.leaderId ? it.currentPrice + it.minIncrement : it.startPrice);
  const bid = { userId: uid, amount: amt, at: Date.now() };
  it.currentPrice = amt; it.leaderId = uid; it.bidCount++;
  if (it.endsAt - Date.now() < 30000) it.endsAt += 30000;
  s.bids[id].unshift(bid);
  return { item: it, bid };
}
function loadS() {
  try { S = JSON.parse(localStorage.getItem(KEY)); } catch { S = null; }
  if (!S || !S.items || S.items.every(i => i.endsAt <= Date.now())) S = seed();
  saveS();
}
function saveS() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }
const bad = m => { throw new Error(m); };
const pubUser = u => ({ id: u.id, name: u.name, email: u.email, role: 'user', approved: true });
const curUser = () => S.users.find(u => u.id === S.session) || null;

async function api(path, opts = {}) {
  const method = opts.method || 'GET', body = opts.body || {};
  if (!S) loadS();
  let m;
  if (path === '/me') { const u = curUser(); return { user: u ? pubUser(u) : null }; }
  if (path === '/logout') { S.session = null; saveS(); return {}; }
  if (path === '/register') {
    const name = String(body.name || '').trim(), email = String(body.email || '').trim().toLowerCase(), password = String(body.password || '');
    if (name.length < 2 || name.length > 40) bad('الاسم من 2 إلى 40 حرفًا.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) bad('البريد الإلكتروني غير صحيح.');
    if (!/^05\d{8}$/.test(String(body.phone || '').replace(/[\s-]/g, ''))) bad('رقم الجوال بصيغة 05XXXXXXXX.');
    if (body.acceptTerms !== true) bad('يلزم قبول الشروط وسياسة الخصوصية.');
    if (password.length < 8) bad('كلمة المرور 8 أحرف على الأقل.');
    if (S.users.some(u => u.email === email)) bad('تعذّر إنشاء الحساب بهذه البيانات.');
    const u = { id: 1000 + S.nextUid++, name, email, password };
    S.users.push(u); S.session = u.id; saveS();
    return { user: pubUser(u) };
  }
  if (path === '/login') {
    const email = String(body.email || '').trim().toLowerCase();
    const u = S.users.find(x => x.email === email && x.password === String(body.password || ''));
    if (!u) bad('البريد أو كلمة المرور غير صحيحة.');
    S.session = u.id; saveS();
    return { user: pubUser(u) };
  }
  if (path === '/items') return { now: Date.now(), premiumPct: 0, vatPct: 15, categories: CATEGORIES, items: S.items };
  if ((m = path.match(/^\/items\/(\d+)$/))) {
    const it = S.items.find(i => i.id === +m[1]); if (!it) bad('القطعة غير موجودة.');
    return { now: Date.now(), item: it, bids: S.bids[it.id] };
  }
  if ((m = path.match(/^\/items\/(\d+)\/bid$/)) && method === 'POST') {
    const u = curUser(); if (!u) bad('سجّل الدخول أولًا.');
    const it = S.items.find(i => i.id === +m[1]); if (!it) bad('القطعة غير موجودة.');
    const amount = body.amount;
    if (!Number.isInteger(amount) || amount < 1) bad('أدخل مبلغًا صحيحًا بالريال (بدون كسور).');
    if (it.category === 'عقارات') bad('المزايدة على العقارات غير مفعّلة حاليًا.');
    if (it.endsAt <= Date.now()) bad('انتهى هذا المزاد.');
    if (it.leaderId === u.id) bad('أنت صاحب أعلى مزايدة بالفعل.');
    const min = it.leaderId ? it.currentPrice + it.minIncrement : it.startPrice;
    if (amount < min) bad('أقل مبلغ مسموح الآن: ' + min.toLocaleString('ar-SA') + ' ر.س');
    const r = addBid(S, it.id, u.id, amount); saveS();
    return r;
  }
  bad('غير متاح في النسخة التجريبية.');
}
function toast(t) {
  const e = $('toast'); e.textContent = t; e.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), 3000);
}
function msg(t, err) { const e = $('msg'); e.textContent = t; e.className = 'msg' + (err ? ' err' : ''); }
function clock(ms) {
  if (ms <= 0) return 'انتهى';
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  const p = n => String(n).padStart(2, '0');
  return (d ? d + ' يوم ' : '') + (h || d ? h + ':' : '') + p(m) + ':' + p(x);
}

/* ---------- المستخدم ---------- */
function renderUser() {
  const box = $('userbox');
  if (!me) { box.innerHTML = '<button id="loginBtn" class="primary">دخول / تسجيل</button>'; $('loginBtn').onclick = () => openAuth('login'); return; }
  box.innerHTML = '<span>أهلًا ' + esc(me.name) + '</span>' + '<button id="outBtn">خروج</button>';
  $('outBtn').onclick = async () => { await api('/logout', { method: 'POST', body: {} }); me = null; renderUser(); renderStage(); };
}
let authMode = 'login';
function openAuth(mode) {
  authMode = mode;
  const reg = mode === 'register';
  $('authTitle').textContent = reg ? 'إنشاء حساب' : 'تسجيل الدخول';
  $('nameField').hidden = !reg;
  $('regExtra').hidden = !reg;
  $('authGo').textContent = reg ? 'إنشاء الحساب' : 'دخول';
  $('authSwitch').textContent = reg ? 'لديك حساب؟ سجّل الدخول' : 'ليس لديك حساب؟ سجّل الآن';
  $('aPass').autocomplete = reg ? 'new-password' : 'current-password';
  $('authMsg').textContent = '';
  if (!$('authDlg').open) $('authDlg').showModal();
}
$('authSwitch').onclick = () => openAuth(authMode === 'login' ? 'register' : 'login');
$('authCancel').onclick = () => $('authDlg').close();
$('authForm').onsubmit = async e => {
  e.preventDefault();
  try {
    const body = { email: $('aEmail').value, password: $('aPass').value };
    if (authMode === 'register') Object.assign(body, { name: $('aName').value, phone: $('aPhone').value, acceptTerms: $('aTerms').checked });
    const d = await api(authMode === 'register' ? '/register' : '/login', { method: 'POST', body });
    me = d.user; $('authDlg').close(); $('aPass').value = '';
    renderUser(); renderStage(); toast('أهلًا ' + me.name);
  } catch (err) { $('authMsg').textContent = err.message; }
};

/* ---------- القطع ---------- */
async function loadItems() {
  const d = await api('/items');
  offset = d.now - Date.now();
  fees = { p: d.premiumPct, v: d.vatPct };
  items = new Map(d.items.map(i => [i.id, i]));
  if (!sel || !items.has(sel)) sel = d.items.length ? d.items[0].id : null;
  renderBar(d.categories); renderGrid();
  if (sel) await selectItem(sel, false); else renderStage();
}
async function selectItem(id, scroll = true) {
  sel = id; inputFor = null; imgIdx = 0;
  try { const d = await api('/items/' + id); items.set(id, d.item); bids = d.bids; offset = d.now - Date.now(); } catch { bids = []; }
  renderStage(); renderGrid(); tick();
  if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
}
function renderBar(cats) {
  const list = ['الكل', ...(cats || [])];
  $('bar').innerHTML = list.map(c => '<button class="chip' + (c === filter ? ' on' : '') + '" data-c="' + esc(c) + '">' + esc(c) + '</button>').join('');
  $('bar').querySelectorAll('button').forEach(b => b.onclick = () => { filter = b.dataset.c; renderBar(cats); renderGrid(); });
}
function renderGrid() {
  const list = [...items.values()].filter(i => filter === 'الكل' || i.category === filter);
  $('empty').hidden = items.size > 0;
  $('grid').innerHTML = list.map(i => '<button class="card' + (i.id === sel ? ' sel' : '') + '" data-id="' + i.id + '">' +
    '<div class="art">' + (i.images && i.images.length ? '<img loading="lazy" src="' + esc(i.images[0].url) + '" alt="' + esc(i.title) + '">' : icon(i.category)) + '</div><div class="b"><h3>' + esc(i.title) + '</h3>' +
    '<div class="m"><b data-p="' + i.id + '">' + fmt(i.currentPrice) + '</b><span data-t="' + i.id + '"></span></div></div></button>').join('');
  $('grid').querySelectorAll('.card').forEach(c => c.onclick = () => selectItem(+c.dataset.id));
  tick();
}
function renderStage() {
  const i = items.get(sel);
  $('stage').hidden = !i;
  if (!i) return;
  const im = i.images || [];
  if (imgIdx >= im.length) imgIdx = 0;
  $('art').innerHTML = (im.length ? '<img src="' + esc(im[imgIdx].url) + '" alt="' + esc(i.title) + '">' : icon(i.category)) + '<span class="lot">قطعة رقم ' + i.id + ' · ' + esc(i.category) + '</span>';
  $('thumbs').innerHTML = im.length > 1 ? im.map((x, k) => '<button class="th' + (k === imgIdx ? ' on' : '') + '" data-k="' + k + '" aria-label="صورة ' + (k + 1) + '"><img src="' + esc(x.url) + '" alt=""></button>').join('') : '';
  $('thumbs').querySelectorAll('button').forEach(b => b.onclick = () => { imgIdx = +b.dataset.k; renderStage(); });
  $('name').textContent = i.title;
  $('desc').textContent = i.description;
  const m = minBid(i);
  $('quick').innerHTML = [0, 1, 4].map(k => '<button data-v="' + (m + i.minIncrement * k) + '">' + (m + i.minIncrement * k).toLocaleString('ar-SA') + '</button>').join('');
  $('quick').querySelectorAll('button').forEach(b => b.onclick = () => { $('amt').value = b.dataset.v; });
  msg('');
  renderLive();
}
function renderLive() {
  const i = items.get(sel); if (!i) return;
  const done = ended(i);
  $('priceLbl').textContent = i.leaderId ? 'أعلى مزايدة' : 'سعر الافتتاح';
  $('price').textContent = fmt(i.currentPrice);
  const fee = i.currentPrice * fees.p / 100;
  // تقدير: يُراجع أساس احتساب الضريبة مع محاسب
  $('total').textContent = i.category === 'عقارات' ? 'لا يشمل السعر ضريبة التصرفات العقارية والرسوم.' : 'الإجمالي التقديري شامل ' + (fees.p ? 'عمولة ' + fees.p + '% و' : '') + 'ضريبة ' + fees.v + '%: ' + fmt(Math.round((i.currentPrice + fee) * (1 + fees.v / 100)));
  const mine = me && i.leaderId === me.id;
  $('lead').className = 'lead' + (mine ? ' me' : '');
  if (done) $('lead').textContent = !i.leaderId ? 'انتهى المزاد دون مزايدات.' : mine ? 'مبروك! رسا المزاد عليك بمبلغ ' + fmt(i.currentPrice) : 'رسا المزاد على ' + who(i.leaderId) + ' بمبلغ ' + fmt(i.currentPrice);
  else $('lead').textContent = !i.leaderId ? 'لا توجد مزايدات بعد، كن الأول.' : mine ? 'أنت صاحب أعلى مزايدة' : 'أعلى مزايد: ' + who(i.leaderId);
  $('hist').innerHTML = bids.slice(0, 8).map(b => '<div><span>' + esc(who(b.userId)) + '</span><span>' + fmt(b.amount) + '</span></div>').join('');
  const a = $('amt'), m = minBid(i);
  a.min = m;
  if (document.activeElement !== a && (inputFor !== i.id || +a.value < m)) { a.value = m; inputFor = i.id; }
  $('go').disabled = done;
  $('time').textContent = clock(i.endsAt - now());
  $('time').className = 'time num' + (done ? ' end' : '');
}
function tick() {
  const n = now();
  document.querySelectorAll('[data-t]').forEach(e => {
    const it = items.get(+e.dataset.t); if (!it) return;
    const done = ended(it); e.textContent = clock(it.endsAt - n); e.className = done ? 'end' : '';
  });
  const i = items.get(sel);
  if (i) { $('time').textContent = clock(i.endsAt - n); $('time').className = 'time num' + (ended(i) ? ' end' : ''); if (ended(i) && !$('go').disabled) renderLive(); }
}

/* ---------- المزايدة ---------- */
async function place() {
  const i = items.get(sel); if (!i) return;
  if (!me) { openAuth('login'); return; }
  const amount = Number($('amt').value);
  $('go').disabled = true;
  try {
    const d = await api('/items/' + i.id + '/bid', { method: 'POST', body: { amount } });
    items.set(d.item.id, d.item);
    if (!bids.some(b => b.at === d.bid.at && b.userId === d.bid.userId)) bids.unshift(d.bid);
    msg('تمت مزايدتك بنجاح.'); toast('تمت مزايدتك بنجاح.'); inputFor = null; renderLive(); renderGrid();
  } catch (err) { msg(err.message, true); }
  $('go').disabled = ended(items.get(sel));
}
$('go').onclick = place;
$('amt').addEventListener('keydown', e => { if (e.key === 'Enter') place(); });

/* ---------- مزايدون تجريبيون يحاكون المزايدة اللحظية ---------- */
function onMsg(m) {
  if (!m.item) return;
  const old = items.get(m.item.id);
  items.set(m.item.id, m.item);
  if (m.type === 'bid') {
    if (old && me && old.leaderId === me.id && m.item.leaderId !== me.id) toast('تجاوزك أحد المزايدين في «' + m.item.title + '»');
    if (m.item.id === sel && !bids.some(b => b.at === m.bid.at && b.userId === m.bid.userId)) bids.unshift(m.bid);
    const p = document.querySelector('[data-p="' + m.item.id + '"]'); if (p) p.textContent = fmt(m.item.currentPrice);
  }
  if (m.item.id === sel) { inputFor = null; renderStage(); }
}
function rivals() {
  if (!S) return;
  const live = S.items.filter(i => i.endsAt - Date.now() > 45000 && i.category !== 'عقارات' && i.leaderId !== me?.id);
  if (!live.length || Math.random() > 0.6) return;
  const it = live[Math.floor(Math.random() * live.length)];
  const r = addBid(S, it.id, 101 + Math.floor(Math.random() * 6), null); saveS();
  onMsg({ type: 'bid', item: r.item, bid: r.bid });
}
$('resetDemo').onclick = () => { try { localStorage.removeItem(KEY); } catch {} location.reload(); };

(async () => {
  try { me = (await api('/me')).user; } catch {}
  renderUser();
  try { await loadItems(); } catch (e) { $('empty').hidden = false; $('empty').textContent = 'تعذّر تحميل المزادات.'; }
  setInterval(tick, 1000);
  setInterval(rivals, 20000);
})();
})();
