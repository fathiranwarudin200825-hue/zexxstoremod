import { getSettings, getUser, handleAuthCallback, logout, oauthLogin } from '@netlify/identity';

const paths = {
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  qr: '<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="3" width="6" height="6" rx="1"/><rect x="3" y="15" width="6" height="6" rx="1"/><path d="M15 15h3v3m3-3v6h-6v-3m-3-6v2m-7-2h3m7 0h6"/>',
  bag: '<path d="M5 8h14l2 13H3L5 8Zm4 1V6a3 3 0 0 1 6 0v3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  shield: '<path d="M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10Z"/><path d="m9 12 2 2 4-4"/>',
  headset: '<path d="M3 14v-2a9 9 0 0 1 18 0v2M3 13h4v7H5a2 2 0 0 1-2-2v-5Zm18 0h-4v7h2a2 2 0 0 0 2-2v-5Z"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  bolt: '<path d="m13 2-9 12h7l-1 8 10-12h-7z"/>',
  game: '<path d="M7 8h10c3 0 5 5 5 8s-3 4-5 2l-2-2H9l-2 2c-2 2-5 1-5-2s2-8 5-8Zm1 2v5m-2-2h4m6 0h.01m3 0h.01"/>',
  gift: '<path d="M3 10h18v4H3zM5 14v7h14v-7m-7-4v11m0-11H8a3 3 0 1 1 3-3l1 3Zm0 0h4a3 3 0 1 0-3-3z"/>',
};
const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || ''}</svg>`;
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (symbol) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[symbol]);
const money = (value) => `Rp${new Intl.NumberFormat('id-ID').format(value)}`;
const date = (value) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(value)) + ' WIB';
const byId = (id) => document.getElementById(id);
const empty = (title, detail = '') => `<div class="empty"><b>${escape(title)}</b>${escape(detail)}</div>`;
const note = (message, error = false) => `<p class="notice${error ? ' error' : ''}" role="${error ? 'alert' : 'status'}">${escape(message)}</p>`;
const label = (status) => ({ awaiting_proof: 'Menunggu bukti', pending: 'Menunggu verifikasi', approved: 'Disetujui', rejected: 'Perlu perbaikan', bot: 'ZEXX Bot', queued: 'Menunggu admin', live: 'Chat dengan admin' })[status] || status;
const statusBadge = (status) => `<span class="status ${escape(status)}">${escape(label(status))}</span>`;
const fileTypes = 'image/png,image/jpeg,image/webp';
const google = '<button class="button google" type="button" data-action="login"><span>G</span> Lanjutkan dengan Google</button>';
const state = { products: [], categories: [], category: '', catalogError: false, catalogLoaded: false, user: null, view: '', token: 0, adminTab: 'products', page: 1, chatId: '', seenChat: '' };
const panel = byId('panel');
const content = byId('panel-content');
const preview = [
  { id: 'preview-1', name: 'Paket Digital Harian', categoryId: 'Digital', description: 'Contoh tampilan paket akses digital harian.', price: 11000, art: 'bolt' },
  { id: 'preview-2', name: 'Voucher Game', categoryId: 'Gaming', description: 'Contoh tampilan voucher untuk koleksi game.', price: 22000, art: 'game' },
  { id: 'preview-3', name: 'Paket Akses Bulanan', categoryId: 'Digital', description: 'Contoh tampilan paket akses digital bulanan.', price: 44000, art: 'gift' },
];

async function api(path, { body, method = body ? 'POST' : 'GET' } = {}) {
  let response;
  try { response = await fetch(`/api${path}`, { method, body, cache: 'no-store' }); }
  catch { throw new Error('Tidak terhubung. Periksa koneksi dan coba lagi.'); }
  const result = await response.json().catch(() => null);
  if (!response.ok || result === null) throw new Error(result?.error || 'Layanan belum tersedia. Coba lagi.');
  return result;
}
async function loadSession() {
  await getUser();
  state.user = (await api('/session')).user;
  byId('account-label').textContent = state.user ? (state.user.isAdmin ? 'Admin' : 'Akun') : 'Masuk';
}
async function loadCatalog() {
  try { Object.assign(state, await api('/catalog'), { catalogError: false }); }
  catch { state.catalogError = true; }
  state.catalogLoaded = true;
  renderCatalog();
}
function renderCatalog() {
  if (!state.catalogLoaded) return;
  const demo = !state.products.length || state.catalogError;
  const groups = demo ? [{ id: 'Digital', name: 'Digital' }, { id: 'Gaming', name: 'Gaming' }] : state.categories;
  const items = demo ? preview : state.products;
  if (!groups.some((group) => group.id === state.category)) state.category = '';
  const filters = [{ id: '', name: 'Semua Produk' }, ...groups];
  byId('categories').innerHTML = filters.map((group) => `<button class="chip ${group.id === state.category ? 'selected' : ''}" aria-pressed="${group.id === state.category}" data-action="category" data-id="${escape(group.id)}">${escape(group.name)}</button>`).join('');
  const query = byId('search').value.trim().toLowerCase();
  const visible = items.filter((item) => (!state.category || item.categoryId === state.category) && `${item.name} ${item.description}`.toLowerCase().includes(query));
  if (state.catalogError) byId('catalog-meta').innerHTML = 'Katalog gagal dimuat · contoh tidak dijual <button class="chip" data-action="reload">Muat ulang</button>';
  else byId('catalog-meta').textContent = demo ? `${visible.length} contoh produk · penjualan belum dibuka` : `${visible.length} produk`;
  byId('products').innerHTML = visible.length ? visible.map((item) => {
    const group = groups.find(({ id }) => id === item.categoryId)?.name || 'Produk digital';
    return `<article class="card"><div class="card-cover"><span class="tag">${escape(group.toUpperCase())}</span>${item.photo ? `<img loading="lazy" src="${escape(item.photo)}" alt="${escape(item.name)}">` : `<span class="art-icon">${icon(item.art || 'bolt')}</span>`}</div><div class="card-body"><h3>${escape(item.name)}</h3><p>${escape(item.description)}</p><div class="card-price"><strong>${money(item.price)}</strong><span class="stock">${demo ? 'Contoh' : item.stock ? `Stok ${item.stock}` : 'Stok habis'}</span></div><button class="button ${demo ? 'secondary' : 'red'}" data-action="buy" data-id="${escape(item.id)}" ${!demo && !item.stock ? 'disabled' : ''}>${icon('bag')} ${demo ? 'Lihat Contoh' : 'Beli Sekarang'}</button></div></article>`;
  }).join('') : empty('Produk tidak ditemukan', 'Coba kata pencarian atau kategori lain.');
}
function open(title, view, wide = false) {
  state.token += 1;
  state.view = view;
  state.seenChat = '';
  panel.classList.toggle('wide', wide);
  byId('panel-title').textContent = title;
  content.innerHTML = empty('Memuat…');
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
  return state.token;
}
function current(token) { return panel.open && state.token === token; }
let toastTimer;
function toast(message) {
  byId('toast').textContent = message;
  byId('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { byId('toast').hidden = true; }, 3900);
}
function viewError(token, error) { if (current(token)) content.innerHTML = note(error.message, true); }
function loginPanel(title, view, explanation) {
  open(title, view);
  content.innerHTML = `<div class="box stack"><p>${escape(explanation)}</p>${google}<p class="muted">Belanja dan pembayaran tetap bisa dilakukan tanpa akun.</p><div data-feedback></div></div>`;
}
function accountPanel() {
  if (!state.user) return loginPanel('Masuk ke ZEXX STORE', 'account', 'Masuk dengan akun Google untuk menggunakan CS Center Live.');
  open('Akun Google', 'account');
  content.innerHTML = `<div class="box stack"><p>Masuk sebagai <b>${escape(state.user.email)}</b>.</p><div class="actions">${state.user.isAdmin ? '<button class="button red" data-view="admin">Buka Panel Admin</button>' : ''}<button class="button secondary" data-action="logout">Keluar</button></div><div data-feedback></div></div>`;
}
function checkout(productId) {
  const item = [...state.products, ...preview].find(({ id }) => id === productId);
  if (!item) return;
  open('Checkout QRIS', 'checkout');
  if (productId.startsWith('preview-')) {
    content.innerHTML = `<div class="box stack"><h3>${escape(item.name)}</h3><p class="muted">${escape(item.description)}</p>${note('Produk ini hanya contoh katalog dan tidak menerima pembayaran.')}</div>`;
    return;
  }
  content.innerHTML = `<form class="stack" data-form="checkout"><input type="hidden" name="product" value="${escape(item.id)}"><div class="box"><h3>${escape(item.name)}</h3><p class="muted">${escape(item.description)}</p><b>${money(item.price)} / unit</b></div><label class="field">Nama pembeli<input name="buyer" autocomplete="name" required maxlength="100"></label><label class="field">Email atau WhatsApp<input name="contact" value="${escape(state.user?.email)}" required maxlength="150"></label><div class="split"><label class="field">Jumlah<input type="number" name="quantity" required min="1" max="${Math.min(item.stock, 20)}" value="1" data-price="${item.price}"></label><div class="box">Total<br><strong id="total">${money(item.price)}</strong></div></div><button class="button red" type="submit">${icon('qr')} Buat Nomor Transaksi</button><div data-feedback></div></form>`;
}
const orderId = (order) => encodeURIComponent(order.id);
function pay(order) {
  open('Detail Transaksi', 'order');
  const canUpload = ['awaiting_proof', 'rejected'].includes(order.status);
  const holdUntil = new Date(new Date(order.createdAt).getTime() + 20 * 60_000);
  const expired = Date.now() >= holdUntil.getTime();
  const qrPath = `/api/orders/${orderId(order)}/qr`;
  content.innerHTML = `<div class="stack"><div class="box"><div class="order-line"><h3>${escape(order.number)}</h3>${statusBadge(order.status)}</div><p>${escape(order.productName)} × ${order.quantity}</p><p>Total: <b>${money(order.price * order.quantity)}</b></p><p class="muted">${date(order.createdAt)}</p></div>${order.note ? note(order.note) : ''}${order.status === 'awaiting_proof' && !expired ? `<div class="box stack"><img class="qr" src="${qrPath}" alt="Kode QRIS ZEXX STORE"><p>Cocokkan nama merchant di aplikasi pembayaran, lalu bayar persis <strong>${money(order.price * order.quantity)}</strong>. Jangan membayar dua kali.</p><p class="muted">Stok ditahan hingga ${date(holdUntil)}. Unggah screenshot setelah membayar.</p><a class="anchor-link" href="${qrPath}" target="_blank" rel="noopener">Buka gambar QRIS</a></div>` : ''}${order.status === 'awaiting_proof' && expired ? note('Penahanan stok berakhir. Jangan lakukan pembayaran baru untuk pesanan ini. Jika sudah membayar, unggah bukti agar admin dapat membantu.') : ''}${order.status === 'rejected' ? note('Jangan membayar ulang. Unggah screenshot yang benar atau hubungi admin.') : ''}${canUpload ? `<form class="box stack" data-form="proof" data-id="${orderId(order)}"><label class="field">Screenshot pembayaran (wajib)<input name="file" type="file" accept="${fileTypes}" required></label><p class="muted">PNG, JPG, atau WebP · maksimal 4 MB</p><button type="submit" class="button red">Kirim Bukti Pembayaran</button><div data-feedback></div></form>` : ''}${order.hasProof ? `<a class="anchor-link" href="/api/orders/${orderId(order)}/proof" target="_blank" rel="noopener">Lihat screenshot yang dikirim</a>` : ''}<button class="button secondary" data-view="history">Kembali ke Riwayat</button></div>`;
}
let buyerOrders = [];
async function history() {
  const token = open('Riwayat Transaksi', 'history');
  try {
    buyerOrders = await api('/orders');
    if (!current(token)) return;
    content.innerHTML = `<div class="stack"><p class="muted">Transaksi tamu tersedia di browser ini. Transaksi yang dibuat sambil masuk bisa dilihat dari akun yang sama.</p>${buyerOrders.length ? `<div class="list">${buyerOrders.map((order) => `<div class="box order-line"><div><b>${escape(order.number)}</b><div class="muted">${escape(order.productName)} · ${money(order.price * order.quantity)}</div>${statusBadge(order.status)}</div><button class="button secondary" data-action="order" data-id="${orderId(order)}">Lihat Detail</button></div>`).join('')}</div>` : empty('Belum ada transaksi', 'Pesanan akan terlihat setelah kamu membuat nomor transaksi.')}</div>`;
  } catch (error) { viewError(token, error); }
}

function conversationMarkup(admin = false) {
  return `<div class="stack"><div id="chat-status"></div><div class="thread" id="chat-messages" role="log" aria-live="polite"><p class="muted">Memuat percakapan…</p></div>${admin ? '' : '<div id="chat-shortcuts" class="actions"></div>'}<form class="compose" data-form="${admin ? 'admin-reply' : 'chat'}"><input aria-label="Pesan" name="body" type="text" maxlength="2000" placeholder="Tulis pesan…"><div class="row"><input aria-label="Lampirkan gambar atau PDF" name="file" type="file" accept="${fileTypes},application/pdf"><button class="button red" type="submit">Kirim ${icon('arrow')}</button></div><p class="muted">Lampiran gambar atau PDF · maksimum 4 MB</p><div data-feedback></div></form></div>`;
}
function conversation(data, admin = false) {
  const list = byId('chat-messages');
  if (!list) return;
  byId('chat-status').innerHTML = statusBadge(data.status);
  const fingerprint = `${data.status}:${data.messages.at(-1)?.id ?? ''}`;
  if (state.seenChat !== fingerprint) {
    state.seenChat = fingerprint;
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 85;
    list.innerHTML = data.messages.map((item) => `<div class="bubble ${item.sender === (admin ? 'admin' : 'buyer') ? 'mine' : ''}"><b>${({ admin: 'Admin ZEXX', bot: 'ZEXX Bot', buyer: admin ? 'Pembeli' : 'Anda' })[item.sender]}</b>${escape(item.body)}${item.hasAttachment ? `<a class="file-link" href="/api/chat/file/${Number(item.id)}">${escape(item.filename || 'Unduh lampiran')}</a>` : ''}</div>`).join('');
    if (atBottom) list.scrollTop = list.scrollHeight;
  }
  if (!admin) byId('chat-shortcuts').innerHTML = data.status === 'bot' ? '<button class="chip" data-action="quick" data-id="Cara bayar QRIS?">Cara bayar</button><button class="chip" data-action="quick" data-id="Bagaimana cek status transaksi?">Cek status</button><button class="button red" data-action="human">Hubungi Admin</button>' : '';
}
async function openChat() {
  if (!state.user) return loginPanel('CS Center Live', 'chat', 'Masuk dengan Google untuk mengobrol dengan ZEXX Bot atau meminta bantuan langsung dari admin.');
  const token = open('CS Center Live', 'chat');
  content.innerHTML = conversationMarkup();
  try { const data = await api('/chat'); if (current(token)) conversation(data); }
  catch (error) { if (current(token)) byId('chat-messages').innerHTML = note(error.message, true); }
}

let adminCatalog;
const adminTabs = { products: 'Produk', categories: 'Kategori', orders: 'Transaksi', inbox: 'CS Live', qris: 'Pengaturan QRIS' };
function adminBody(html) { content.innerHTML = `<div class="tabs" aria-label="Menu admin">${Object.entries(adminTabs).map(([id, name]) => `<button class="chip ${id === state.adminTab ? 'selected' : ''}" aria-pressed="${id === state.adminTab}" data-action="admin-tab" data-id="${id}">${name}</button>`).join('')}</div><div id="admin-body">${html}</div>`; }
function productForm(item = {}) {
  const groups = adminCatalog.categories;
  return `<form class="box stack" data-form="product"><h3>${item.id ? 'Edit Produk' : 'Tambah Produk'}</h3><input type="hidden" name="id" value="${escape(item.id)}"><label class="field">Nama<input name="name" required maxlength="120" value="${escape(item.name)}"></label><label class="field">Deskripsi<textarea name="description" maxlength="1300">${escape(item.description)}</textarea></label><label class="field">Kategori<select name="category"><option value="">Tanpa kategori</option>${groups.map((group) => `<option value="${escape(group.id)}" ${group.id === item.categoryId ? 'selected' : ''}>${escape(group.name)}</option>`).join('')}</select></label><div class="split"><label class="field">Harga (Rp)<input type="number" name="price" required min="1" max="100000000" value="${escape(item.price)}"></label><label class="field">Stok<input type="number" name="stock" required min="0" max="100000" value="${item.stock ?? 0}"></label></div><label class="field">${item.photo ? 'Ganti Foto' : 'Foto Produk'}<input type="file" name="photo" accept="${fileTypes}"></label><label><input type="checkbox" name="active" ${item.active !== 0 ? 'checked' : ''}> Tampilkan di katalog</label><div class="actions"><button class="button red" type="submit">Simpan Produk</button>${item.id ? '<button class="button secondary" data-action="product-new" type="button">Batal Edit</button>' : ''}</div><div data-feedback></div></form>`;
}
function categoriesAdmin() {
  return `<div class="stack"><form class="box stack" data-form="category"><label class="field">Tambah kategori<input name="name" required maxlength="60" placeholder="Nama kategori baru"></label><button class="button red" type="submit">Tambah Kategori</button><div data-feedback></div></form>${adminCatalog.categories.map((group) => `<form class="box stack" data-form="category"><input type="hidden" name="id" value="${escape(group.id)}"><label class="field">Nama kategori<input name="name" required maxlength="60" value="${escape(group.name)}"></label><div class="actions"><button class="button secondary" type="submit">Simpan</button><button class="button secondary" data-action="category-delete" data-id="${escape(group.id)}" type="button">Hapus</button></div><div data-feedback></div></form>`).join('') || empty('Belum ada kategori', 'Tambahkan kategori untuk mengelompokkan produk.')}</div>`;
}
const adminOrder = (order) => `<article class="box stack"><div class="order-line"><h3>${escape(order.number)}</h3>${statusBadge(order.status)}</div><p><b>${escape(order.productName)} × ${order.quantity} · ${money(order.price * order.quantity)}</b><br>${escape(order.buyer)} · ${escape(order.contact)}<br><span class="muted">${date(order.createdAt)}</span></p>${order.reference ? `<p>Ref. QRIS: ${escape(order.reference)}</p>` : ''}${order.note ? note(order.note) : ''}${order.hasProof ? `<details><summary>Lihat screenshot bukti</summary><p><a href="/api/orders/${orderId(order)}/proof" target="_blank" rel="noopener"><img class="proof" loading="lazy" src="/api/orders/${orderId(order)}/proof" alt="Bukti transaksi ${escape(order.number)}"></a></p></details>` : ''}${order.status === 'pending' ? `<form class="stack" data-form="review" data-id="${orderId(order)}"><p class="notice">Cocokkan nominal, waktu, dan referensi dengan mutasi merchant. Screenshot saja bukan konfirmasi dana masuk.</p><label class="field">Referensi mutasi QRIS (wajib untuk setujui)<input name="reference" maxlength="100"></label><label class="field">Catatan untuk pembeli (wajib untuk tolak)<input name="note" maxlength="300"></label><div class="actions"><button class="button red" name="status" value="approved" type="submit">Setujui Pembayaran</button><button class="button secondary" name="status" value="rejected" type="submit">Tolak Bukti</button></div><div data-feedback></div></form>` : ''}</article>`;
async function admin() {
  if (!state.user) return loginPanel('Panel Admin', 'admin', 'Gunakan akun Google pemilik toko untuk mengelola ZEXX STORE.');
  if (!state.user.isAdmin) { open('Panel Admin', 'admin'); content.innerHTML = note('Akses ini hanya untuk akun Google pemilik toko.', true); return; }
  const token = open('Panel Admin', 'admin', true);
  const tab = state.adminTab;
  adminBody(empty('Memuat…'));
  try {
    if (tab === 'orders') {
      const result = await api(`/admin/orders?page=${state.page}`);
      if (current(token)) byId('admin-body').innerHTML = `<div class="stack">${result.rows.length ? result.rows.map(adminOrder).join('') : empty('Belum ada transaksi', 'Pesanan pembeli muncul di sini.')}<div class="actions"><button class="button secondary" data-action="orders-prev" ${state.page <= 1 ? 'disabled' : ''}>Sebelumnya</button><span>Halaman ${state.page}</span><button class="button secondary" data-action="orders-next" ${!result.next ? 'disabled' : ''}>Selanjutnya</button></div></div>`;
    } else if (tab === 'inbox') {
      const html = `<div class="admin-grid"><aside class="list" id="inbox-list"></aside><div id="inbox-thread">${state.chatId ? conversationMarkup(true) : empty('Pilih percakapan', 'Permintaan “Hubungi Admin” muncul di sini.')}</div></div>`;
      if (current(token)) byId('admin-body').innerHTML = html;
      await refreshChat();
    } else {
      adminCatalog = await api('/admin/catalog');
      if (!current(token)) return;
      const adminContent = byId('admin-body');
      if (tab === 'categories') adminContent.innerHTML = categoriesAdmin();
      if (tab === 'qris') adminContent.innerHTML = `<form class="box stack" data-form="qris"><h3>QRIS Merchant</h3><img src="${escape(adminCatalog.qr)}" class="qr" alt="QRIS aktif"><p class="muted">Pindai dan pastikan nama merchant benar sebelum menerima pesanan. Penggantian hanya berlaku untuk transaksi baru.</p><label class="field">Unggah QRIS baru<input name="file" type="file" accept="${fileTypes}" required></label><button class="button red" type="submit">Simpan QRIS</button><div data-feedback></div></form>`;
      if (tab === 'products') adminContent.innerHTML = `<div class="admin-grid"><div id="product-form">${productForm()}</div><aside class="list">${adminCatalog.products.map((item) => `<div class="box order-line"><div class="row">${item.photo ? `<img class="admin-thumb" src="${escape(item.photo)}" alt="">` : ''}<div><b>${escape(item.name)}</b><p class="muted">${money(item.price)} · stok ${item.stock} · ${item.active ? 'Tayang' : 'Disembunyikan'}</p></div></div><button class="button secondary" data-action="product-edit" data-id="${escape(item.id)}">Edit</button></div>`).join('') || empty('Belum ada produk', 'Tambahkan produk pertama untuk mulai jualan.')}</aside></div>`;
    }
  } catch (error) { if (current(token)) byId('admin-body').innerHTML = note(error.message, true); }
}
let refreshing = false;
async function refreshChat() {
  if (refreshing || !panel.open || !state.user || document.hidden) return;
  if (state.view !== 'chat' && !(state.view === 'admin' && state.adminTab === 'inbox' && state.user.isAdmin)) return;
  refreshing = true;
  const token = state.token;
  const thread = state.chatId;
  try {
    if (state.view === 'chat') {
      const data = await api('/chat');
      if (current(token)) conversation(data);
    } else {
      const [inbox, data] = await Promise.all([api('/admin/chats'), thread ? api(`/admin/chat/${encodeURIComponent(thread)}`) : null]);
      if (!current(token) || thread !== state.chatId) return;
      const list = byId('inbox-list');
      if (!list) return;
      list.innerHTML = inbox.length ? inbox.map((item) => `<button class="button secondary" data-action="thread" data-id="${escape(item.id)}">${escape(item.buyer)} ${statusBadge(item.status)}</button>`).join('') : empty('Belum ada permintaan CS');
      if (data) conversation(data, true);
    }
  } catch (error) {
    if (current(token) && byId('inbox-list')) byId('inbox-list').innerHTML = note(error.message, true);
  } finally { refreshing = false; }
}
setInterval(refreshChat, 5000);

async function shortcut(button, action) {
  const data = new FormData();
  if (action === 'human') data.set('escalate', '1');
  else data.set('body', button.dataset.id);
  const token = state.token;
  button.disabled = true;
  try { const result = await api('/chat', { body: data }); if (current(token)) conversation(result); }
  catch (error) { if (current(token)) content.querySelector('[data-feedback]').innerHTML = note(error.message, true); }
  finally { button.disabled = false; }
}
const views = { account: accountPanel, history, chat: openChat, admin };
document.addEventListener('click', async (event) => {
  const control = event.target.closest('[data-view],[data-action]');
  if (!control) return;
  if (control.dataset.view) { await views[control.dataset.view]?.(); return; }
  const { action, id } = control.dataset;
  if (action === 'category') { state.category = id; renderCatalog(); }
  if (action === 'reload') await loadCatalog();
  if (action === 'buy') checkout(id);
  if (action === 'order') { const order = buyerOrders.find((item) => item.id === id); if (order) pay(order); }
  if (action === 'login') {
    sessionStorage.setItem('zexx-return', state.view);
    const token = state.token;
    control.disabled = true;
    try {
      const settings = await getSettings();
      if (!settings.providers.google) throw new Error('Login Google belum aktif untuk situs ini.');
      if (current(token)) oauthLogin('google');
    } catch (error) {
      if (error.message !== 'Redirecting to OAuth provider' && current(token)) content.querySelector('[data-feedback]').innerHTML = note(error.message, true);
    } finally { control.disabled = false; }
  }
  if (action === 'logout') {
    try { await logout(); state.user = null; byId('account-label').textContent = 'Masuk'; panel.close(); toast('Berhasil keluar.'); }
    catch (error) { content.querySelector('[data-feedback]').innerHTML = note(error.message, true); }
  }
  if (action === 'quick' || action === 'human') await shortcut(control, action);
  if (action === 'admin-tab') { state.adminTab = id; state.page = 1; await admin(); }
  if (action === 'orders-prev' || action === 'orders-next') { state.page += action === 'orders-prev' ? -1 : 1; await admin(); }
  if (action === 'product-new') byId('product-form').innerHTML = productForm();
  if (action === 'product-edit') {
    const item = adminCatalog.products.find((product) => product.id === id);
    if (item) { byId('product-form').innerHTML = productForm(item); byId('product-form').scrollIntoView({ block: 'nearest' }); }
  }
  if (action === 'category-delete') {
    if (control.dataset.confirm !== 'true') {
      control.dataset.confirm = 'true'; control.textContent = 'Konfirmasi Hapus';
      return;
    }
    try { await api(`/admin/categories/${encodeURIComponent(id)}`, { method: 'DELETE' }); await admin(); void loadCatalog(); }
    catch (error) { control.closest('form').querySelector('[data-feedback]').innerHTML = note(error.message, true); }
  }
  if (action === 'thread') {
    state.chatId = id;
    state.seenChat = '';
    byId('inbox-thread').innerHTML = conversationMarkup(true);
    await refreshChat();
  }
});
document.addEventListener('submit', async (event) => {
  const form = event.target.closest('form[data-form]');
  if (!form) return;
  event.preventDefault();
  const feedback = form.querySelector('[data-feedback]');
  feedback.innerHTML = '';
  const data = new FormData(form, event.submitter);
  if (Array.from(data.values()).some((value) => value instanceof File && value.size > 4 * 1024 * 1024)) { feedback.innerHTML = note('Ukuran maksimum file 4 MB.', true); return; }
  const token = state.token;
  const thread = state.chatId;
  const { form: kind, id } = form.dataset;
  const paths = { checkout: '/orders', proof: `/orders/${id}/proof`, chat: '/chat', 'admin-reply': `/admin/chat/${encodeURIComponent(thread)}`, product: '/admin/products', category: '/admin/categories', review: `/admin/orders/${id}/review`, qris: '/admin/qr' };
  const buttons = Array.from(form.querySelectorAll('button[type=submit]'));
  buttons.forEach((button) => { button.disabled = true; });
  try {
    const result = await api(paths[kind], { body: data });
    if (['product', 'category', 'review'].includes(kind)) void loadCatalog();
    if (!current(token) || (kind === 'admin-reply' && thread !== state.chatId)) return;
    if (kind === 'checkout' || kind === 'proof') pay(result);
    else if (kind === 'chat' || kind === 'admin-reply') { form.reset(); conversation(result, kind === 'admin-reply'); }
    else {
      await admin();
      if (byId('admin-body')) byId('admin-body').insertAdjacentHTML('afterbegin', note('Perubahan berhasil disimpan.'));
    }
  } catch (error) { feedback.innerHTML = note(error.message, true); }
  finally { buttons.forEach((button) => { button.disabled = false; }); }
});
document.addEventListener('input', (event) => {
  if (event.target.id === 'search') renderCatalog();
  if (event.target.dataset.price) byId('total').textContent = money(Number(event.target.dataset.price) * Number(event.target.value));
});
byId('close').addEventListener('click', () => panel.close());
panel.addEventListener('close', () => { state.view = ''; state.token += 1; });
document.querySelectorAll('[data-icon]').forEach((element) => { element.innerHTML = icon(element.dataset.icon); });
void loadCatalog();
try {
  const callback = await handleAuthCallback();
  await loadSession();
  if (callback && state.user) {
    const returnView = sessionStorage.getItem('zexx-return');
    sessionStorage.removeItem('zexx-return');
    await views[returnView]?.();
  }
} catch (error) { toast(error.message || 'Sesi Google belum tersedia.'); }
