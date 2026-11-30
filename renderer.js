const ZALO_URL = 'https://chat.zalo.me/';
const COLORS = ['#0068ff', '#7c3aed', '#059669', '#ea580c', '#db2777', '#0891b2', '#ca8a04', '#4f46e5'];
const $ = (s) => document.querySelector(s);

const accList = $('#accounts');
const views = $('#views');
const welcome = $('#welcome');
const tip = $('#tip');
const menu = $('#menu');

let accounts = loadAccounts();
let activeId = localStorage.getItem('mz.active');
let menuTarget = null;
const state = {};   // id -> { status, unread, readyAt }

// ================= Lưu trữ =================
function loadAccounts() {
  let list = [];
  try { list = JSON.parse(localStorage.getItem('mz.accounts')) || []; } catch { list = []; }
  // Bản cũ chưa có trường "custom": coi tên tự đặt là tên riêng
  list.forEach((a) => { if (a.custom === undefined) a.custom = !/^(Zalo|Tài khoản) \d+$/.test(a.name); });
  return list;
}
function save() { localStorage.setItem('mz.accounts', JSON.stringify(accounts)); }
const byId = (id) => accounts.find((a) => a.id === id);
const itemEl = (id) => accList.querySelector(`.acc[data-id="${id}"]`);
const viewEl = (id) => document.getElementById('wv-' + id);
const st = (id) => (state[id] ||= { status: 'loading', unread: 0, readyAt: 0 });
const isCompact = () => document.body.classList.contains('compact');

function initials(name) {
  const w = (name || '').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '?';
  return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : w[0].slice(0, 2)).toUpperCase();
}

// Dòng chữ nhỏ dưới tên
function subText(acc) {
  const s = st(acc.id);
  switch (s.status) {
    case 'qr':    return 'Chưa đăng nhập · bấm để quét mã QR';
    case 'error': return 'Mất kết nối · bấm nút Tải lại';
    case 'proxyerr': return 'Lỗi proxy · bấm ⋯ → Cài đặt proxy';
    case 'online':
      if (s.unread) return `${s.unread} tin nhắn chưa đọc`;
      if (acc.zaloName && acc.zaloName !== acc.name) return acc.zaloName;
      return 'Đang hoạt động';
    default: return 'Đang tải…';
  }
}

// ================= Toast & tooltip =================
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3800);
}

function showTip(el, title, sub = '') {
  tip.innerHTML = '';
  tip.append(title);
  if (sub) {
    const s = document.createElement('div');
    s.className = 'tip-sub';
    s.textContent = sub;
    tip.append(s);
  }
  const r = el.getBoundingClientRect();
  tip.classList.add('show');
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  const inBottomRow = el.closest('.tools') && !isCompact();
  if (inBottomRow) {            // hiện phía trên nút
    tip.style.left = Math.max(6, r.left + r.width / 2 - tw / 2) + 'px';
    tip.style.top = r.top - th - 8 + 'px';
  } else {                      // hiện bên phải
    tip.style.left = r.right + 10 + 'px';
    tip.style.top = r.top + r.height / 2 - th / 2 + 'px';
  }
}
const hideTip = () => tip.classList.remove('show');

function bindTip(el, getTitle, getSub) {
  el.addEventListener('mouseenter', () => {
    const t = getTitle();
    if (t) showTip(el, t, getSub ? getSub() : '');
  });
  el.addEventListener('mouseleave', hideTip);
  el.addEventListener('mousedown', hideTip);
}

// ================= Hộp thoại =================
function dialog({ title, text = '', input = null, okText = 'Đồng ý', danger = false }) {
  return new Promise((resolve) => {
    const bg = $('#modalBg'), inp = $('#mInput'), ok = $('#mOk'), cc = $('#mCancel');
    $('#mTitle').textContent = title;
    $('#mText').textContent = text;
    inp.style.display = input === null ? 'none' : 'block';
    inp.value = input ?? '';
    ok.textContent = okText;
    ok.className = 'btn ' + (danger ? 'danger' : 'primary');
    bg.classList.add('show');
    setTimeout(() => { (input === null ? ok : inp).focus(); if (input !== null) inp.select(); }, 30);

    const done = (val) => {
      bg.classList.remove('show');
      ok.onclick = cc.onclick = bg.onclick = document.onkeydown = null;
      resolve(val);
    };
    ok.onclick = () => done(input === null ? true : inp.value.trim());
    cc.onclick = () => done(input === null ? false : null);
    bg.onclick = (e) => { if (e.target === bg) cc.onclick(); };
    document.onkeydown = (e) => {
      if (e.key === 'Escape') cc.onclick();
      if (e.key === 'Enter') ok.onclick();
    };
  });
}

// ================= Danh sách tài khoản =================
function paintItem(acc) {
  const el = itemEl(acc.id);
  if (!el) return;
  const s = st(acc.id);

  const av = el.querySelector('.avatar');
  if (acc.avatar && /^https:\/\/[^"'()\s]+$/.test(acc.avatar)) {
    av.style.backgroundImage = `url("${acc.avatar}")`;
    av.textContent = '';
  } else {
    av.style.backgroundImage = '';
    av.textContent = initials(acc.name);
  }
  av.style.backgroundColor = acc.color;

  el.querySelector('.dot').className = 'dot ' + (s.status === 'proxyerr' ? 'error' : s.status);
  el.querySelector('.nm').textContent = acc.name;
  const sub = el.querySelector('.sub');
  sub.textContent = subText(acc);
  sub.className = 'sub ' + (s.status === 'proxyerr' ? 'error' : s.status);

  const n = s.unread > 99 ? '99+' : String(s.unread);
  el.querySelector('.count').textContent = n;
  el.querySelector('.badge').textContent = n;
  el.classList.toggle('unread', s.unread > 0);
  el.classList.toggle('has-proxy', !!acc.proxyLabel);
}

function makeItem(acc) {
  const el = document.createElement('div');
  el.className = 'acc';
  el.dataset.id = acc.id;
  el.draggable = true;
  el.innerHTML = `
    <div class="av-wrap"><div class="avatar"></div><span class="dot"></span><span class="badge"></span></div>
    <div class="row-text">
      <div class="nm-line"><div class="nm"></div><span class="px-ic"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/></svg></span></div>
      <div class="sub"></div>
    </div>
    <span class="count"></span>
    <button class="more"><svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button>`;

  el.onclick = () => activate(acc.id);
  el.oncontextmenu = (e) => { e.preventDefault(); openMenu(acc.id, e.clientX, e.clientY); };
  const more = el.querySelector('.more');
  more.onclick = (e) => {
    e.stopPropagation();
    const r = more.getBoundingClientRect();
    openMenu(acc.id, r.left, r.bottom + 4);
  };
  bindTip(more, () => 'Tuỳ chọn');
  bindTip(el.querySelector('.px-ic'), () => 'Đang dùng proxy', () => acc.proxyLabel || '');

  // Tooltip chỉ cần khi thanh bên thu gọn
  bindTip(el, () => {
    if (!isCompact()) return '';
    const i = accounts.indexOf(acc) + 1;
    return acc.name + (i <= 9 ? `  ·  Ctrl+${i}` : '');
  }, () => subText(acc));

  // Kéo thả để sắp xếp
  el.ondragstart = (e) => { el.classList.add('dragging'); e.dataTransfer.setData('text/plain', acc.id); hideTip(); };
  el.ondragend = () => { el.classList.remove('dragging'); accList.querySelectorAll('.drop-target').forEach((x) => x.classList.remove('drop-target')); };
  el.ondragover = (e) => { e.preventDefault(); el.classList.add('drop-target'); };
  el.ondragleave = () => el.classList.remove('drop-target');
  el.ondrop = (e) => {
    e.preventDefault();
    el.classList.remove('drop-target');
    const from = accounts.findIndex((a) => a.id === e.dataTransfer.getData('text/plain'));
    const to = accounts.indexOf(acc);
    if (from < 0 || from === to) return;
    const [moved] = accounts.splice(from, 1);
    accounts.splice(to, 0, moved);
    save();
    accounts.forEach((a) => accList.appendChild(itemEl(a.id)));
  };

  accList.appendChild(el);
  paintItem(acc);
}

function updateCounts() {
  const total = Object.values(state).reduce((s, x) => s + (x.unread || 0), 0);
  const tb = $('#totalBadge');
  tb.textContent = total > 99 ? '99+ tin mới' : `${total} tin mới`;
  tb.classList.toggle('show', total > 0);
  $('#accCount').textContent = accounts.length ? accounts.length : '';
  window.api.setUnread(total);
}

// ================= Khung Zalo =================
// Đọc trạng thái trang Zalo: đã đăng nhập chưa, ảnh đại diện, tên
const PROBE_JS = `(() => {
  const host = location.hostname;
  let avatar = null, name = null;
  for (const i of document.querySelectorAll('img')) {
    const r = i.getBoundingClientRect();
    if (r.left < 90 && r.top < 120 && r.width >= 28 && r.width <= 72 && /^https:/.test(i.src)) {
      avatar = i.src;
      const holder = i.closest('[title]');
      name = i.alt || i.title || (holder && holder.getAttribute('title')) || null;
      break;
    }
  }
  return { host, avatar, name };
})()`;

async function probe(acc) {
  const wv = viewEl(acc.id);
  const s = st(acc.id);
  if (!wv || !s.readyAt || s.status === 'error' || s.status === 'proxyerr') return;
  let r;
  try { r = await wv.executeJavaScript(PROBE_JS); } catch { return; }
  if (!r) return;

  let status = s.status;
  if (/(^|\.)id\.zalo\.me$/.test(r.host)) status = 'qr';
  else if (r.host === 'chat.zalo.me' && (r.avatar || Date.now() - s.readyAt > 15000)) status = 'online';

  let dirty = false;
  if (status === 'online') {
    if (r.avatar && r.avatar !== acc.avatar) { acc.avatar = r.avatar; dirty = true; }
    const nm = (r.name || '').trim();
    if (nm.length >= 2 && !/avatar|ảnh đại diện/i.test(nm) && nm !== acc.zaloName) {
      acc.zaloName = nm;
      if (!acc.custom) acc.name = nm;     // chưa tự đặt tên → dùng tên Zalo
      dirty = true;
    }
  }
  if (dirty) save();
  if (dirty || status !== s.status) { s.status = status; paintItem(acc); }
}

setInterval(() => accounts.forEach(probe), 4000);

function makeView(acc) {
  const wv = document.createElement('webview');
  wv.id = 'wv-' + acc.id;
  wv.setAttribute('partition', 'persist:zalo-' + acc.id);
  wv.setAttribute('allowpopups', '');

  wv.addEventListener('page-title-updated', (e) => {
    const m = e.title.match(/\((\d+)\)/);
    st(acc.id).unread = m ? Number(m[1]) : 0;
    paintItem(acc);
    updateCounts();
  });
  wv.addEventListener('did-start-loading', () => {
    const s = st(acc.id);
    if (s.status === 'error' || s.status === 'proxyerr') { s.status = 'loading'; paintItem(acc); }
  });
  wv.addEventListener('dom-ready', () => {
    st(acc.id).readyAt = Date.now();
    if (acc.zoom && acc.zoom !== 1) wv.setZoomFactor(acc.zoom);
    setTimeout(() => probe(acc), 1500);
  });
  wv.addEventListener('did-fail-load', (e) => {
    if (!e.isMainFrame || e.errorCode === -3) return;
    const PROXY_ERRORS = [-111, -115, -120, -127, -130, -336];
    st(acc.id).status = acc.proxyLabel && PROXY_ERRORS.includes(e.errorCode) ? 'proxyerr' : 'error';
    paintItem(acc);
  });
  views.appendChild(wv);
  // Gắn proxy cho tài khoản này xong mới mở Zalo
  window.api.applyProxy(acc.id).catch(() => {}).finally(() => { wv.src = ZALO_URL; });
}

function activate(id) {
  if (!byId(id)) return;
  activeId = id;
  localStorage.setItem('mz.active', id);
  accList.querySelectorAll('.acc').forEach((e) => e.classList.toggle('active', e.dataset.id === id));
  document.querySelectorAll('webview').forEach((w) => w.classList.toggle('show', w.id === 'wv-' + id));
  welcome.classList.add('hide');
  $('#zoomLabel').textContent = Math.round((byId(id).zoom || 1) * 100) + '%';
  viewEl(id)?.focus();
}

function showWelcome() {
  activeId = null;
  localStorage.removeItem('mz.active');
  welcome.classList.remove('hide');
}

// ================= Chức năng =================
async function addAccount() {
  const res = await proxyDialog({
    title: 'Thêm tài khoản Zalo',
    intro: 'Có thể gán proxy riêng cho tài khoản này (không bắt buộc). Nên chọn ngay từ đầu để lần đăng nhập đầu tiên đã đi qua proxy.',
    okText: 'Tiếp tục'
  });
  if (res === undefined) return;   // bấm Huỷ

  const n = accounts.length + 1;
  const acc = {
    id: Date.now().toString(36),
    name: 'Tài khoản ' + n,
    custom: false,
    color: COLORS[accounts.length % COLORS.length],
    zoom: 1
  };
  if (res.cfg) {
    const ok = await window.api.saveProxy(acc.id, res.cfg);
    if (!ok) { toast('Thông tin proxy chưa hợp lệ.'); return; }
    acc.proxyLabel = proxyLabel(res.cfg);
  }
  accounts.push(acc);
  save();
  makeItem(acc);
  makeView(acc);
  activate(acc.id);
  updateCounts();
  accList.scrollTop = accList.scrollHeight;
  toast('Mở Zalo trên điện thoại → bấm biểu tượng quét mã → quét mã QR trên màn hình. Tên và ảnh sẽ tự cập nhật sau khi đăng nhập.');
}

async function editProxy(id) {
  const acc = byId(id);
  if (!acc) return;
  const cur = await window.api.getProxy(id);
  const res = await proxyDialog({
    title: `Proxy cho “${acc.name}”`,
    intro: 'Đổi proxy sẽ tải lại Zalo của tài khoản này. Đăng nhập vẫn được giữ.',
    okText: 'Lưu', initial: cur, id
  });
  if (res === undefined) return;
  const ok = await window.api.saveProxy(id, res.cfg);
  if (!ok) { toast('Thông tin proxy chưa hợp lệ.'); return; }
  acc.proxyLabel = res.cfg ? proxyLabel(res.cfg) : '';
  save();
  st(id).status = 'loading';
  paintItem(acc);
  viewEl(id)?.reload();
  toast(res.cfg ? `Đã gán proxy ${acc.proxyLabel}.` : 'Đã bỏ proxy, dùng mạng trực tiếp.');
}

// ================= Hộp thoại proxy =================
const proxyLabel = (c) => `${c.type === 'socks5' ? 'SOCKS5' : 'HTTP'} ${c.host}:${c.port}`;

function parseProxy(str) {
  let s = (str || '').trim();
  let type = null, user = '', pass = '', host = '', port = '';
  const m = s.match(/^(https?|socks5h?|socks)(:\/\/)/i);
  if (m) { type = /socks/i.test(m[1]) ? 'socks5' : 'http'; s = s.slice(m[0].length); }
  s = s.replace(/\/+$/, '');
  if (s.includes('@')) {
    const at = s.lastIndexOf('@');
    const cred = s.slice(0, at), hp = s.slice(at + 1);
    const ci = cred.indexOf(':');
    user = ci < 0 ? cred : cred.slice(0, ci);
    pass = ci < 0 ? '' : cred.slice(ci + 1);
    [host, port = ''] = hp.split(':');
  } else {
    const p = s.split(':');
    host = p[0] || ''; port = p[1] || ''; user = p[2] || ''; pass = p.slice(3).join(':');
  }
  return { type, host, port, user, pass };
}

function proxyDialog({ title, intro = '', okText = 'Lưu', initial = null, id = null }) {
  return new Promise((resolve) => {
    const bg = $('#proxyBg');
    const f = {
      paste: $('#pxPaste'), host: $('#pxHost'), port: $('#pxPort'),
      user: $('#pxUser'), pass: $('#pxPass')
    };
    const result = $('#pxResult'), note = $('#pxNote');
    let type = initial ? initial.type : 'none';
    let keepPass = !!(initial && initial.hasPass);

    $('#pxTitle').textContent = title;
    $('#pxIntro').textContent = intro;
    $('#pxOk').textContent = okText;
    f.paste.value = '';
    f.host.value = initial ? initial.host : '';
    f.port.value = initial ? initial.port : '';
    f.user.value = initial ? initial.user : '';
    f.pass.value = '';
    f.pass.placeholder = keepPass ? '(giữ nguyên mật khẩu đã lưu)' : 'không bắt buộc';
    result.className = ''; result.textContent = '';

    const setType = (t) => {
      type = t;
      $('#pxType').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === t));
      $('#pxFields').classList.toggle('off', t === 'none');
      $('#pxTest').style.visibility = t === 'none' ? 'hidden' : 'visible';
      $('#pxAuth').style.display = t === 'socks5' ? 'none' : '';
      note.textContent = t === 'socks5' ? 'SOCKS5 trong ứng dụng không hỗ trợ tài khoản/mật khẩu. Nếu proxy cần mật khẩu, hãy chọn HTTP.' : '';
      result.className = ''; result.textContent = '';
    };
    setType(type);

    const readCfg = () => {
      if (type === 'none') return null;
      return {
        type,
        host: f.host.value.trim(),
        port: f.port.value.trim(),
        user: type === 'http' ? f.user.value.trim() : '',
        pass: type === 'http' ? f.pass.value : '',
        keepPass: keepPass && !f.pass.value
      };
    };
    const check = (c) => {
      if (!c) return '';
      if (!/^[A-Za-z0-9.\-]{1,253}$/.test(c.host)) return 'Địa chỉ proxy chưa đúng.';
      const p = Number(c.port);
      if (!Number.isInteger(p) || p < 1 || p > 65535) return 'Cổng phải là số từ 1 đến 65535.';
      return '';
    };
    const showErr = (msg) => { result.className = 'err'; result.textContent = msg; };

    $('#pxType').onclick = (e) => { if (e.target.dataset.v) setType(e.target.dataset.v); };
    f.paste.oninput = () => {
      const p = parseProxy(f.paste.value);
      if (p.type) setType(p.type); else if (type === 'none') setType('http');
      f.host.value = p.host; f.port.value = p.port;
      if (type === 'http') { f.user.value = p.user; f.pass.value = p.pass; keepPass = false; }
    };
    f.pass.oninput = () => { if (f.pass.value) keepPass = false; };

    $('#pxTest').onclick = async () => {
      const c = readCfg();
      const err = check(c);
      if (err) return showErr(err);
      result.className = 'wait'; result.textContent = 'Đang kiểm tra proxy…';
      $('#pxTest').disabled = true;
      const r = await window.api.testProxy(c, id);
      $('#pxTest').disabled = false;
      if (!r.ok) return showErr('✗ ' + r.error);
      let country = r.country || '';
      try { country = new Intl.DisplayNames(['vi'], { type: 'region' }).of(r.country) || country; } catch {}
      result.className = 'ok';
      result.textContent = `✓ Proxy hoạt động · IP: ${r.ip}${country ? ' · ' + country : ''}${r.city ? ' (' + r.city + ')' : ''}`;
    };

    const close = (val) => {
      bg.classList.remove('show');
      document.removeEventListener('keydown', onKey, true);
      resolve(val);
    };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(undefined); } };
    document.addEventListener('keydown', onKey, true);
    $('#pxCancel').onclick = () => close(undefined);
    bg.onclick = (e) => { if (e.target === bg) close(undefined); };
    $('#pxOk').onclick = () => {
      const c = readCfg();
      const err = check(c);
      if (err) return showErr(err);
      close({ cfg: c });
    };

    bg.classList.add('show');
    setTimeout(() => (type === 'none' ? $('#pxOk') : f.host).focus(), 30);
  });
}

async function renameAccount(id) {
  const acc = byId(id);
  const name = await dialog({
    title: 'Đổi tên hiển thị',
    text: acc.zaloName ? `Tên Zalo: ${acc.zaloName}. Để trống nếu muốn dùng lại tên Zalo.` : '',
    input: acc.name,
    okText: 'Lưu'
  });
  if (name === null) return;
  if (name === '') { acc.custom = false; acc.name = acc.zaloName || acc.name; }
  else { acc.custom = true; acc.name = name; }
  save();
  paintItem(acc);
}

async function removeAccount(id) {
  const acc = byId(id);
  const ok = await dialog({
    title: `Xoá “${acc.name}”?`,
    text: 'Tài khoản sẽ bị đăng xuất và TOÀN BỘ dữ liệu của nó trên máy này sẽ bị xoá. ' +
          'Các tài khoản khác không bị ảnh hưởng. Tin nhắn vẫn còn trên điện thoại.',
    okText: 'Xoá', danger: true
  });
  if (!ok) return;

  // 1. Gỡ khỏi giao diện và danh sách
  viewEl(id)?.remove();
  itemEl(id)?.remove();
  delete state[id];
  accounts = accounts.filter((a) => a.id !== id);
  save();
  updateCounts();
  if (activeId === id) accounts.length ? activate(accounts[0].id) : showWelcome();

  // 2. Xoá dữ liệu + thư mục của riêng tài khoản này
  const r = await window.api.clearPartition('persist:zalo-' + id);
  if (r && r.ok && !r.removed) {
    // Thư mục còn bị giữ → khởi động lại để xoá sạch
    await dialog({
      title: 'Đã xoá tài khoản',
      text: 'App sẽ khởi động lại trong giây lát để xoá sạch dữ liệu còn lại. Các tài khoản khác vẫn giữ đăng nhập.',
      okText: 'Khởi động lại'
    });
    window.api.relaunch();
    return;
  }
  toast(`Đã xoá hoàn toàn “${acc.name}”.`);
}

function openMenu(id, x, y) {
  menuTarget = id;
  hideTip();
  menu.classList.add('show');
  menu.style.left = Math.min(x, window.innerWidth - menu.offsetWidth - 8) + 'px';
  menu.style.top = Math.min(y, window.innerHeight - menu.offsetHeight - 8) + 'px';
}
menu.onclick = (e) => {
  const act = e.target.dataset.act;
  if (!act) return;
  menu.classList.remove('show');
  if (act === 'rename') renameAccount(menuTarget);
  if (act === 'proxy') editProxy(menuTarget);
  if (act === 'reload') { viewEl(menuTarget)?.reload(); toast('Đang tải lại…'); }
  if (act === 'remove') removeAccount(menuTarget);
};
document.addEventListener('mousedown', (e) => { if (!menu.contains(e.target)) menu.classList.remove('show'); });
window.addEventListener('blur', () => menu.classList.remove('show'));

function setZoom(z) {
  const acc = byId(activeId), wv = viewEl(activeId);
  if (!acc || !wv) return toast('Hãy chọn một tài khoản trước.');
  acc.zoom = Math.min(2, Math.max(0.6, Math.round(z * 10) / 10));
  wv.setZoomFactor(acc.zoom);
  save();
  $('#zoomLabel').textContent = Math.round(acc.zoom * 100) + '%';
}

function setCompact(on) {
  document.body.classList.toggle('compact', on);
  localStorage.setItem('mz.compact', on ? '1' : '0');
  hideTip();
}

// ================= Kéo đổi độ rộng thanh bên =================
const DEF_W = 270, MIN_W = 170, MAX_W = 480, COMPACT_W = 76;
const clampW = (w) => Math.min(MAX_W, Math.max(MIN_W, Math.round(w)));
let sbWidth = clampW(Number(localStorage.getItem('mz.width')) || DEF_W);
const applyWidth = () => document.body.style.setProperty('--sb-w', sbWidth + 'px');

const resizer = $('#resizer');
resizer.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  hideTip();
  document.body.classList.add('resizing');   // lớp phủ chặn khung Zalo "nuốt" chuột khi kéo

  // Giữ nguyên kích thước khung Zalo trong lúc kéo để nó không phải vẽ lại liên tục
  const frozenW = views.offsetWidth;
  const webviews = [...document.querySelectorAll('webview')];
  webviews.forEach((w) => { w.style.right = 'auto'; w.style.width = frozenW + 'px'; });

  let lastX = e.clientX, raf = 0;
  const startW = sbWidth;   // độ rộng trước khi kéo (để mở rộng lại sau khi thu gọn)
  const apply = () => {
    raf = 0;
    const x = Math.min(MAX_W, Math.max(COMPACT_W, Math.round(lastX)));
    if (x < MIN_W) {
      // Hẹp hơn mức tối thiểu → hiện dạng thu gọn nhưng vẫn chạy theo chuột
      if (!isCompact()) setCompact(true);
      document.body.style.setProperty('--sb-cw', x + 'px');
    } else {
      if (isCompact()) setCompact(false);
      document.body.style.removeProperty('--sb-cw');
      if (x !== sbWidth) { sbWidth = x; applyWidth(); }
    }
  };
  const move = (ev) => {
    lastX = ev.clientX;
    if (!raf) raf = requestAnimationFrame(apply);   // tối đa 1 lần cập nhật mỗi khung hình
  };
  const up = () => {
    if (raf) { cancelAnimationFrame(raf); apply(); }
    document.body.classList.remove('resizing');
    // Thả chuột ở dạng thu gọn → trượt nhẹ về đúng kích thước thu gọn
    requestAnimationFrame(() => document.body.style.removeProperty('--sb-cw'));
    if (isCompact()) { sbWidth = startW; applyWidth(); }
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    webviews.forEach((w) => { w.style.right = ''; w.style.width = ''; });  // Zalo vẽ lại 1 lần
    localStorage.setItem('mz.width', sbWidth);  // nhớ cho lần sau
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
});
resizer.addEventListener('dblclick', () => {   // bấm đúp → về mặc định
  sbWidth = DEF_W;
  applyWidth();
  setCompact(false);
  localStorage.setItem('mz.width', sbWidth);
  toast('Đã đưa thanh bên về độ rộng mặc định.');
});

// ================= Gắn sự kiện =================
$('#addBtn').onclick = addAccount;
$('#welcomeAdd').onclick = addAccount;
$('#zoomIn').onclick = () => setZoom((byId(activeId)?.zoom || 1) + 0.1);
$('#zoomOut').onclick = () => setZoom((byId(activeId)?.zoom || 1) - 0.1);
$('#zoomLabel').onclick = () => setZoom(1);
$('#reloadBtn').onclick = () => {
  const wv = viewEl(activeId);
  if (wv) { wv.reload(); toast('Đang tải lại…'); } else toast('Hãy chọn một tài khoản trước.');
};
$('#fullBtn').onclick = async () => $('#fullBtn').classList.toggle('on', await window.api.toggleFullscreen());
$('#pinBtn').onclick = async () => {
  const on = await window.api.togglePin();
  $('#pinBtn').classList.toggle('on', on);
  toast(on ? 'Đã ghim: cửa sổ luôn nằm trên cùng.' : 'Đã bỏ ghim.');
};
$('#collapseBtn').onclick = () => setCompact(!isCompact());

document.querySelectorAll('[data-tip]').forEach((el) => bindTip(el, () => el.dataset.tip));
bindTip($('#collapseBtn'), () => (isCompact() ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'));
bindTip($('#addBtn'), () => (isCompact() ? 'Thêm tài khoản Zalo' : ''));

window.api.onSwitch((n) => { if (accounts[n - 1]) activate(accounts[n - 1].id); });

// ================= Khởi động =================
applyWidth();
requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove('preload')));
setCompact(localStorage.getItem('mz.compact') === '1');
accounts.forEach((a) => { makeItem(a); makeView(a); });
updateCounts();
// Dọn dữ liệu của các tài khoản đã xoá trước đây
window.api.cleanupPartitions(accounts.map((a) => a.id)).catch(() => {});
if (activeId && byId(activeId)) activate(activeId);
else if (accounts.length) activate(accounts[0].id);
else showWelcome();
