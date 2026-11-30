const { app, BrowserWindow, ipcMain, session, shell, Tray, Menu, nativeImage, safeStorage, net } = require('electron');
const path = require('path');
const fs = require('fs');

// ---- Tên app + giữ dữ liệu đăng nhập từ bản cũ "Multi Zalo" ----
app.setName('ZMultiplex');
(() => {
  const appData = app.getPath('appData');
  const newDir = path.join(appData, 'ZMultiplex');
  const oldDir = path.join(appData, 'Multi Zalo');
  try {
    if (!fs.existsSync(newDir) && fs.existsSync(oldDir)) fs.renameSync(oldDir, newDir);
  } catch (e) { console.error('Không chuyển được dữ liệu cũ:', e); }
  app.setPath('userData', newDir);
})();

// ---- Xoá thư mục dữ liệu của tài khoản đã xoá ----
const partDir = () => path.join(app.getPath('userData'), 'Partitions');
const pendingFile = () => path.join(app.getPath('userData'), 'pending-delete.json');
const PART_NAME = /^zalo-[a-z0-9]+$/;

function readPending() {
  try { return JSON.parse(fs.readFileSync(pendingFile(), 'utf8')).filter((n) => PART_NAME.test(n)); }
  catch { return []; }
}
function writePending(list) {
  try {
    if (list.length) fs.writeFileSync(pendingFile(), JSON.stringify(list));
    else fs.rmSync(pendingFile(), { force: true });
  } catch (e) { console.error('pending-delete:', e); }
}
function tryRemove(name) {
  const dir = path.join(partDir(), name);
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }); } catch { /* đang bị giữ */ }
  return !fs.existsSync(dir);
}

// Lúc khởi động (trước khi Electron mở các phiên): xoá nốt các thư mục còn chờ
writePending(readPending().filter((n) => !tryRemove(n)));

// User-Agent Chrome thật để Zalo Web chạy bình thường
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const ICON = path.join(__dirname, 'assets', 'icon-small.png');

let win = null;
let tray = null;
let quitting = false;
let lastUnread = 0;
let trayHintShown = false;
const configuredSessions = new WeakSet();

// Chỉ cho mở 1 cửa sổ ZMultiplex
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
}
app.setAppUserModelId('vn.ndcsemi.zmultiplex');

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    title: 'ZMultiplex',
    icon: ICON,
    backgroundColor: '#17181b',
    autoHideMenuBar: true,
    // Ẩn thanh tiêu đề của Windows, tự vẽ thanh riêng (logo to hơn),
    // vẫn giữ 3 nút Thu nhỏ / Phóng to / Đóng gốc của Windows
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#17181b', symbolColor: '#c9cdd3', height: 40 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      webviewTag: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.removeMenu();
  win.loadFile('index.html');
  win.on('focus', () => win.flashFrame(false));

  // Bấm X thì thu xuống khay hệ thống để vẫn nhận tin nhắn
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (!trayHintShown && tray) {
      trayHintShown = true;
      tray.displayBalloon({
        iconType: 'info',
        title: 'ZMultiplex vẫn đang chạy',
        content: 'Bạn vẫn nhận được tin nhắn. Muốn thoát hẳn: chuột phải biểu tượng ở góc phải thanh Taskbar → Thoát.'
      });
    }
  });
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setToolTip('ZMultiplex');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Mở ZMultiplex', click: showWindow },
    { type: 'separator' },
    { label: 'Thoát', click: () => { quitting = true; app.quit(); } }
  ]));
  tray.on('click', showWindow);
}

// Cấu hình cho mỗi khung Zalo (webview)
app.on('web-contents-created', (_e, contents) => {
  // Phím tắt Ctrl+1..9 để chuyển tài khoản (kể cả khi đang gõ trong Zalo)
  contents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.control && /^[1-9]$/.test(input.key) && win) {
      event.preventDefault();
      win.webContents.send('switch-account', Number(input.key));
    }
  });

  if (contents.getType() !== 'webview') return;
  contents.setUserAgent(UA);

  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\/([a-z0-9-]+\.)*(zalo\.me|zaloapp\.com)\//i.test(url)) {
      return { action: 'allow', overrideBrowserWindowOptions: { icon: ICON, autoHideMenuBar: true } };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  // Menu chuột phải cơ bản cho ô nhập / chữ bôi đen
  contents.on('context-menu', (_ev, params) => {
    const items = [];
    if (params.isEditable) {
      items.push({ label: 'Cắt', role: 'cut' }, { label: 'Sao chép', role: 'copy' },
                 { label: 'Dán', role: 'paste' }, { type: 'separator' }, { label: 'Chọn tất cả', role: 'selectAll' });
    } else if (params.selectionText) {
      items.push({ label: 'Sao chép', role: 'copy' });
    }
    if (items.length) Menu.buildFromTemplate(items).popup();
  });

  const ses = contents.session;
  if (!configuredSessions.has(ses)) {
    configuredSessions.add(ses);
    ses.setUserAgent(UA);
    ses.setPermissionRequestHandler((_wc, permission, cb) => {
      cb(['notifications', 'media', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen'].includes(permission));
    });
  }
});


// =====================================================================
//  PROXY RIÊNG CHO TỪNG TÀI KHOẢN
//  Lưu ở userData/proxies.json, mật khẩu mã hoá bằng safeStorage (DPAPI)
// =====================================================================
const proxyFile = () => path.join(app.getPath('userData'), 'proxies.json');
const ID_RE = /^[a-z0-9]+$/;
let proxyStore = null;
const authByPartition = new Map();   // partition -> { user, pass }
const authTries = new Map();         // chống lặp vô hạn khi sai mật khẩu

function loadProxies() {
  if (proxyStore) return proxyStore;
  try { proxyStore = JSON.parse(fs.readFileSync(proxyFile(), 'utf8')) || {}; } catch { proxyStore = {}; }
  return proxyStore;
}
function saveProxies() {
  try { fs.writeFileSync(proxyFile(), JSON.stringify(proxyStore || {}, null, 2)); }
  catch (e) { console.error('saveProxies:', e); }
}
function encPass(s) {
  if (!s) return '';
  if (safeStorage.isEncryptionAvailable()) return 'enc:' + safeStorage.encryptString(s).toString('base64');
  return 'raw:' + Buffer.from(s, 'utf8').toString('base64');
}
function decPass(s) {
  if (!s) return '';
  try {
    if (s.startsWith('enc:')) return safeStorage.decryptString(Buffer.from(s.slice(4), 'base64'));
    if (s.startsWith('raw:')) return Buffer.from(s.slice(4), 'base64').toString('utf8');
  } catch (e) { console.error('decPass:', e); }
  return '';
}
function validProxy(c) {
  return !!c && ['http', 'socks5'].includes(c.type) &&
    typeof c.host === 'string' && /^[A-Za-z0-9.\-]{1,253}$/.test(c.host.trim()) &&
    Number.isInteger(Number(c.port)) && Number(c.port) > 0 && Number(c.port) < 65536;
}
const proxyRules = (c) => `${c.type === 'socks5' ? 'socks5' : 'http'}://${c.host.trim()}:${Number(c.port)}`;

async function applyProxy(id) {
  const part = 'persist:zalo-' + id;
  const ses = session.fromPartition(part);
  const c = loadProxies()[id];
  authTries.delete(part);
  if (validProxy(c)) {
    await ses.setProxy({ proxyRules: proxyRules(c), proxyBypassRules: '<local>' });
    if (c.user) authByPartition.set(part, { user: c.user, pass: decPass(c.pass) });
    else authByPartition.delete(part);
  } else {
    await ses.setProxy({ mode: 'direct' });
    authByPartition.delete(part);
  }
  try { await ses.closeAllConnections(); } catch {}
}

// Proxy hỏi tài khoản/mật khẩu → tự điền theo đúng tài khoản Zalo
app.on('login', (event, wc, _details, authInfo, callback) => {
  if (!authInfo || !authInfo.isProxy || !wc) return;
  for (const [part, cred] of authByPartition) {
    if (session.fromPartition(part) !== wc.session) continue;
    event.preventDefault();
    const n = (authTries.get(part) || 0) + 1;
    authTries.set(part, n);
    if (n > 3) { callback(); return; }          // sai nhiều lần → dừng, báo lỗi proxy
    callback(cred.user, cred.pass);
    setTimeout(() => authTries.delete(part), 10000);
    return;
  }
});

ipcMain.handle('apply-proxy', async (_e, id) => {
  if (typeof id !== 'string' || !ID_RE.test(id)) return false;
  await applyProxy(id);
  return true;
});

ipcMain.handle('get-proxy', (_e, id) => {
  const c = loadProxies()[id];
  if (!c) return null;
  return { type: c.type, host: c.host, port: c.port, user: c.user || '', hasPass: !!c.pass };
});

ipcMain.handle('save-proxy', async (_e, id, cfg) => {
  if (typeof id !== 'string' || !ID_RE.test(id)) return false;
  const all = loadProxies();
  if (!cfg) {
    delete all[id];
  } else {
    if (!validProxy(cfg)) return false;
    const old = all[id];
    all[id] = {
      type: cfg.type,
      host: cfg.host.trim(),
      port: Number(cfg.port),
      user: cfg.type === 'http' ? String(cfg.user || '').trim() : '',
      pass: cfg.type !== 'http' ? '' : cfg.pass ? encPass(String(cfg.pass)) : (cfg.keepPass && old ? old.pass : '')
    };
  }
  saveProxies();
  await applyProxy(id);
  return true;
});

function explainNetError(msg) {
  const m = String(msg || '');
  if (m.includes('ERR_PROXY_CONNECTION_FAILED')) return 'Không kết nối được tới proxy (sai địa chỉ/cổng, hoặc proxy đã tắt).';
  if (m.includes('ERR_TUNNEL_CONNECTION_FAILED')) return 'Proxy từ chối kết nối (thường do sai tài khoản/mật khẩu hoặc proxy hết hạn).';
  if (m.includes('ERR_PROXY_AUTH')) return 'Sai tài khoản/mật khẩu proxy.';
  if (m.includes('ERR_SOCKS_CONNECTION_FAILED')) return 'Không kết nối được tới proxy SOCKS5.';
  if (m.includes('ERR_NAME_NOT_RESOLVED')) return 'Không tìm thấy địa chỉ proxy, kiểm tra lại tên miền.';
  if (m.includes('ERR_TIMED_OUT') || m.includes('ERR_CONNECTION_TIMED_OUT')) return 'Proxy phản hồi quá chậm.';
  if (m.includes('ERR_INTERNET_DISCONNECTED')) return 'Máy đang mất mạng.';
  return 'Lỗi: ' + m;
}

// Kiểm tra proxy: đi ra Internet qua proxy, lấy IP + quốc gia
ipcMain.handle('test-proxy', async (_e, cfg, id) => {
  if (!validProxy(cfg)) return { ok: false, error: 'Thông tin proxy chưa hợp lệ (kiểm tra địa chỉ và cổng).' };
  let pass = cfg.pass || '';
  if (!pass && cfg.keepPass && typeof id === 'string' && ID_RE.test(id)) {
    const c = loadProxies()[id];
    if (c) pass = decPass(c.pass);
  }
  const ses = session.fromPartition('proxytest-' + Date.now());   // phiên tạm, không lưu
  await ses.setProxy({ proxyRules: proxyRules(cfg) });

  return new Promise((resolve) => {
    let done = false, tries = 0;
    const finish = (r) => { if (!done) { done = true; clearTimeout(timer); resolve(r); } };
    const req = net.request({ url: 'https://ipinfo.io/json', session: ses, useSessionCookies: false });
    const timer = setTimeout(() => { try { req.abort(); } catch {} finish({ ok: false, error: 'Hết thời gian chờ (15 giây). Proxy chậm hoặc không hoạt động.' }); }, 15000);
    req.on('login', (_authInfo, cb) => {
      tries++;
      if (cfg.type === 'http' && cfg.user && tries <= 2) cb(String(cfg.user), pass);
      else { cb(); finish({ ok: false, error: cfg.user ? 'Sai tài khoản/mật khẩu proxy.' : 'Proxy yêu cầu tài khoản/mật khẩu.' }); }
    });
    req.on('response', (res) => {
      let body = '';
      res.on('data', (d) => { body += d; });
      res.on('end', () => {
        if (res.statusCode !== 200) return finish({ ok: false, error: 'Proxy trả về mã lỗi ' + res.statusCode + '.' });
        try {
          const j = JSON.parse(body);
          finish({ ok: true, ip: j.ip, country: j.country, city: j.city, org: j.org });
        } catch { finish({ ok: false, error: 'Không đọc được phản hồi qua proxy.' }); }
      });
    });
    req.on('error', (err) => finish({ ok: false, error: explainNetError(err && err.message) }));
    req.end();
  });
});

// ---- Giao tiếp với giao diện ----
ipcMain.handle('clear-partition', async (_e, partition) => {
  // Chỉ chấp nhận đúng dạng persist:zalo-<mã> → không thể đụng tới thư mục khác
  if (!/^persist:zalo-[a-z0-9]+$/.test(partition)) return { ok: false };
  const s = session.fromPartition(partition);
  try {
    await s.clearStorageData();   // đăng xuất + xoá cookie, tin nhắn lưu tạm, IndexedDB...
    await s.clearCache();
    await s.clearAuthCache();
  } catch (e) { console.error('clear-partition:', e); }
  const name = partition.slice('persist:'.length);
  const accId = name.slice('zalo-'.length);
  const all = loadProxies();
  if (all[accId]) { delete all[accId]; saveProxies(); }
  authByPartition.delete(partition);
  if (tryRemove(name)) return { ok: true, removed: true };
  // Windows còn giữ file → ghi lại để xoá ngay khi khởi động lại
  const list = readPending();
  if (!list.includes(name)) { list.push(name); writePending(list); }
  return { ok: true, removed: false };
});

// Khởi động lại app (để xoá nốt thư mục đang bị giữ)
ipcMain.handle('relaunch', async () => {
  try { await session.defaultSession.flushStorageData(); } catch {}  // lưu chắc danh sách tài khoản
  quitting = true;
  app.relaunch();
  app.exit(0);
});

// Dọn các thư mục không còn thuộc tài khoản nào trong danh sách
ipcMain.handle('cleanup-partitions', (_e, ids) => {
  if (!Array.isArray(ids)) return 0;
  const keep = new Set(ids.filter((x) => typeof x === 'string').map((id) => 'zalo-' + id));
  let removed = 0;
  const pending = readPending();
  let entries = [];
  try { entries = fs.readdirSync(partDir(), { withFileTypes: true }); } catch { return 0; }
  for (const d of entries) {
    if (!d.isDirectory() || !PART_NAME.test(d.name) || keep.has(d.name)) continue;
    if (tryRemove(d.name)) removed++;
    else if (!pending.includes(d.name)) pending.push(d.name);
  }
  writePending(pending.filter((n) => !keep.has(n)));
  return removed;
});

ipcMain.handle('toggle-fullscreen', () => {
  const v = !win.isFullScreen();
  win.setFullScreen(v);
  return v;
});

ipcMain.handle('toggle-pin', () => {
  const v = !win.isAlwaysOnTop();
  win.setAlwaysOnTop(v);
  return v;
});

ipcMain.on('unread', (_e, total) => {
  if (tray) tray.setToolTip(total ? `ZMultiplex – ${total} tin chưa đọc` : 'ZMultiplex');
  if (total > lastUnread && win && !win.isFocused()) win.flashFrame(true);
  lastUnread = total;
});

app.whenReady().then(() => {
  createTray();
  createWindow();
});
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { if (quitting) app.quit(); });
