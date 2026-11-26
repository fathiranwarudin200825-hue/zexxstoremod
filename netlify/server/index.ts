import { randomBytes, randomUUID } from 'node:crypto';
import { getDatabase } from '@netlify/database';
import { getStore } from '@netlify/blobs';
import { and, desc, eq, gte, or, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/netlify-db';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie, setCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import type { Context } from 'hono';
import { categories, products, settings, orders, threads, messages } from '../../db/schema.ts';

export const config = { path: '/api/*' };
const app = new Hono();
const ownerEmail = 'fathiranwarudin7@gmail.com';
const defaultQR = '/assets/qris-zexx.png';
const connect = () => drizzle({ client: getDatabase() });
const db = () => database ??= connect();
let database: ReturnType<typeof connect> | undefined;
const files = () => getStore({ name: 'zexx-store-files', consistency: 'strong' });
const fail = (status: 400 | 401 | 403 | 404 | 409 | 503, message: string): never => { throw new HTTPException(status, { message }); };
const validId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const id = (value: unknown) => validId(value) ? value : fail(404, 'Data tidak ditemukan.');
const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const number = (value: unknown, min: number, max: number) => {
  const parsed = Number(value);
  if (value == null || value === '' || !Number.isInteger(parsed) || parsed < min || parsed > max) fail(400, 'Periksa kembali nilai angka.');
  return parsed;
};
const form = (context: Context) => context.req.formData().catch(() => fail(400, 'Formulir tidak valid.'));
const withdraw = () => sql`${orders.status} = 'pending' OR (${orders.status} = 'awaiting_proof' AND ${orders.createdAt} > now() - interval '20 minutes')`;

type Identity = { id: string; email: string; isAdmin: boolean };
async function identity(context: Context): Promise<Identity | null> {
  const token = getCookie(context, 'nf_jwt');
  if (!token) return null;
  const origin = process.env.URL || 'https://zexx-store-payment-52a8cd.netlify.app';
  const response = await fetch(new URL('/.netlify/identity/user', origin), {
    headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(6000),
  }).catch(() => null);
  if (!response || response.status >= 500) fail(503, 'Layanan login belum tersedia. Coba lagi.');
  if (!response?.ok) return null;
  const user = await response.json();
  if (!user.id || !user.email || user.app_metadata?.provider !== 'google' || !user.confirmed_at) return null;
  return { id: user.id, email: user.email, isAdmin: user.email.toLowerCase() === ownerEmail };
}
async function account(context: Context) {
  return (await identity(context)) ?? fail(401, 'Masuk dengan Google untuk melanjutkan.');
}
function guest(context: Context) {
  const cookie = getCookie(context, 'zexx_guest');
  if (cookie && /^[a-f0-9]{64}$/.test(cookie)) return cookie;
  const session = randomBytes(32).toString('hex');
  setCookie(context, 'zexx_guest', session, {
    path: '/', secure: new URL(context.req.url).protocol === 'https:', httpOnly: true, sameSite: 'Lax', maxAge: 60 * 60 * 24 * 365,
  });
  return session;
}

async function upload(value: FormDataEntryValue | null, pdf = false) {
  if (!(value instanceof File) || !value.size || value.size > 4 * 1024 * 1024) fail(400, 'Pilih file yang valid (maksimum 4 MB).');
  const file = value as File;
  const buffer = await file.arrayBuffer();
  const bytes = Buffer.from(buffer);
  const mime = bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'image/png'
    : bytes.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'image/jpeg'
    : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp'
    : pdf && bytes.toString('ascii', 0, 5) === '%PDF-' ? 'application/pdf' : '';
  if (!mime) fail(400, pdf ? 'Gunakan PNG, JPEG, WebP, atau PDF.' : 'Gunakan gambar PNG, JPEG, atau WebP.');
  const key = randomUUID();
  const filename = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100) || 'lampiran';
  await files().set(key, buffer, { metadata: { mime, filename } });
  return { key, filename };
}
async function asset(key: string | null, download = false) {
  if (!key) return fail(404, 'File tidak ditemukan.');
  const result = await files().getWithMetadata(key, { type: 'stream' });
  if (!result) return fail(404, 'File tidak ditemukan.');
  const { mime, filename } = result.metadata;
  return new Response(result.data, {
    headers: {
      'Content-Type': typeof mime === 'string' ? mime : 'application/octet-stream', 'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox",
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${filename || 'lampiran'}"`,
    },
  });
}
const paymentQR = async () => (await db().select().from(settings).where(eq(settings.key, 'qris')))[0]?.value || defaultQR;
const orderView = ({ guest: _guest, customerId: _customer, proof, qr: _qr, ...order }: typeof orders.$inferSelect) => ({ ...order, hasProof: Boolean(proof) });
const messageView = ({ attachment, ...message }: typeof messages.$inferSelect) => ({ ...message, hasAttachment: Boolean(attachment) });

app.use('/api/*', async (context, next) => {
  context.header('Cache-Control', 'private, no-store');
  if (!['HEAD', 'GET'].includes(context.req.method)) {
    const requestOrigin = context.req.header('origin');
    if (requestOrigin !== new URL(context.req.url).origin) return fail(403, 'Asal permintaan tidak valid.');
  }
  await next();
});
app.use('/api/*', bodyLimit({ maxSize: 4 * 1024 * 1024 + 64 * 1024, onError: (context) => context.json({ error: 'Ukuran maksimum file 4 MB.' }, 413) }));
app.onError((error, context) => {
  if (error instanceof HTTPException) return context.json({ error: error.message }, error.status);
  console.error('ZEXX request failed:', context.req.method, error.name, (error as { cause?: { code?: string } }).cause?.code || 'unknown');
  return context.json({ error: 'Layanan sedang mengalami gangguan. Coba lagi.' }, 500);
});
app.notFound((context) => context.json({ error: 'Halaman tidak ditemukan.' }, 404));

app.get('/api/session', async (context) => context.json({ user: await identity(context) }));
app.get('/api/catalog', async (context) => {
  const [items, groups] = await Promise.all([
    db().select({
      id: products.id, name: products.name, description: products.description, categoryId: products.categoryId,
      photo: products.photo, price: products.price,
      stock: sql<number>`greatest(0, ${products.stock} - coalesce((select sum(${orders.quantity}) from ${orders} where ${orders.productId} = "products"."id" and (${withdraw()})), 0))`.mapWith(Number).as('available_stock'),
    }).from(products).where(eq(products.active, 1)).orderBy(desc(products.createdAt)),
    db().select().from(categories).orderBy(categories.name),
  ]);
  return context.json({ products: items.map(({ photo, ...item }) => ({ ...item, photo: photo ? `/api/product/${item.id}/photo` : null })), categories: groups });
});
app.get('/api/product/:id/photo', async (context) => {
  const [product] = await db().select().from(products).where(eq(products.id, id(context.req.param('id'))));
  if (!product || (!product.active && !(await identity(context))?.isAdmin)) return fail(404, 'Foto tidak ditemukan.');
  return asset(product.photo);
});

async function ownedOrder(context: Context) {
  const user = await identity(context);
  const [order] = await db().select().from(orders).where(eq(orders.id, id(context.req.param('id'))));
  if (!order || !(user?.isAdmin || (order.customerId ? user?.id === order.customerId : order.guest === guest(context)))) return fail(404, 'Transaksi tidak ditemukan.');
  return order;
}
app.get('/api/orders', async (context) => {
  const user = await identity(context);
  const guestOrders = and(eq(orders.guest, guest(context)), sql`${orders.customerId} IS NULL`);
  const list = await db().select().from(orders).where(user ? or(guestOrders, eq(orders.customerId, user.id)) : guestOrders).orderBy(desc(orders.createdAt)).limit(100);
  return context.json(list.map(orderView));
});
app.post('/api/orders', async (context) => {
  const data = await form(context);
  const productId = id(data.get('product'));
  const buyer = text(data.get('buyer'), 100);
  const contact = text(data.get('contact'), 150);
  const quantity = number(data.get('quantity'), 1, 20);
  if (!buyer || !contact) return fail(400, 'Isi nama dan kontak yang bisa dihubungi.');
  const [user, qr] = await Promise.all([identity(context), paymentQR()]);
  const session = guest(context);
  const order = await db().transaction(async (transaction) => {
    const [product] = await transaction.select().from(products).where(and(eq(products.id, productId), eq(products.active, 1))).for('update');
    if (!product) return fail(404, 'Produk tidak ditemukan.');
    const [reserved] = await transaction.select({ count: sql<number>`coalesce(sum(${orders.quantity}), 0)`.mapWith(Number) })
      .from(orders).where(and(eq(orders.productId, productId), sql`(${withdraw()})`));
    if (product.stock - reserved.count < quantity) return fail(409, 'Stok yang dapat dipesan tidak mencukupi.');
    const [unpaid] = await transaction.select({ count: sql<number>`count(*)`.mapWith(Number) }).from(orders)
      .where(and(eq(orders.guest, session), eq(orders.status, 'awaiting_proof'), gte(orders.createdAt, new Date(Date.now() - 20 * 60_000))));
    if (unpaid.count >= 3) return fail(409, 'Selesaikan transaksi yang masih menunggu pembayaran terlebih dahulu.');
    const orderId = randomUUID();
    const [saved] = await transaction.insert(orders).values({
      id: orderId, number: `ZX-${randomBytes(6).toString('hex').toUpperCase()}`, guest: session, customerId: user?.id,
      buyer, contact, productId, productName: product.name, price: product.price, quantity, qr,
    }).returning();
    return saved;
  });
  return context.json(orderView(order), 201);
});
app.get('/api/orders/:id/qr', async (context) => {
  const order = await ownedOrder(context);
  if (order.status !== 'awaiting_proof' || Date.now() >= order.createdAt.getTime() + 20 * 60_000) return fail(409, 'QRIS tidak lagi aktif untuk transaksi ini.');
  if (order.qr === defaultQR) return context.redirect(defaultQR);
  return asset(order.qr);
});
app.get('/api/orders/:id/proof', async (context) => asset((await ownedOrder(context)).proof));
app.post('/api/orders/:id/proof', async (context) => {
  const order = await ownedOrder(context);
  if (!['awaiting_proof', 'rejected'].includes(order.status)) return fail(409, 'Bukti sudah dikirim.');
  const { key } = await upload((await form(context)).get('file'));
  const [updated] = await db().update(orders).set({ proof: key, status: 'pending', note: null })
    .where(and(eq(orders.id, order.id), eq(orders.status, order.status))).returning();
  if (!updated) {
    await files().delete(key).catch(() => {});
    return fail(409, 'Status transaksi sudah berubah.');
  }
  if (order.proof) await files().delete(order.proof).catch(() => {});
  return context.json(orderView(updated));
});

app.use('/api/admin/*', async (context, next) => {
  if (!(await account(context)).isAdmin) return fail(403, 'Akses ini khusus pemilik toko.');
  await next();
});
app.get('/api/admin/catalog', async (context) => {
  const [items, groups, qr] = await Promise.all([db().select().from(products).orderBy(desc(products.createdAt)), db().select().from(categories).orderBy(categories.name), paymentQR()]);
  return context.json({ products: items.map(({ photo, ...item }) => ({ ...item, photo: photo ? `/api/product/${item.id}/photo` : null })), categories: groups, qr: qr === defaultQR ? defaultQR : '/api/admin/qr' });
});
app.get('/api/admin/qr', async (context) => {
  const qr = await paymentQR();
  return qr === defaultQR ? context.redirect(defaultQR) : asset(qr);
});
app.post('/api/admin/qr', async (context) => {
  const { key } = await upload((await form(context)).get('file'));
  await db().insert(settings).values({ key: 'qris', value: key }).onConflictDoUpdate({ target: settings.key, set: { value: key } });
  return context.json({ ok: true });
});
app.post('/api/admin/categories', async (context) => {
  const data = await form(context);
  const name = text(data.get('name'), 60);
  const category = text(data.get('id'), 36);
  if (!name) return fail(400, 'Isi nama kategori.');
  try {
    if (category) await db().update(categories).set({ name }).where(eq(categories.id, id(category)));
    else await db().insert(categories).values({ name });
  } catch (error) {
    if ((error as { cause?: { code?: string } }).cause?.code === '23505') return fail(409, 'Kategori tersebut sudah ada.');
    throw error;
  }
  return context.json({ ok: true });
});
app.delete('/api/admin/categories/:id', async (context) => {
  await db().delete(categories).where(eq(categories.id, id(context.req.param('id'))));
  return context.json({ ok: true });
});
app.post('/api/admin/products', async (context) => {
  const data = await form(context);
  const name = text(data.get('name'), 120);
  const category = text(data.get('category'), 36);
  const productId = text(data.get('id'), 36);
  if (!name) return fail(400, 'Isi nama produk.');
  const values = {
    name, description: text(data.get('description'), 1300), categoryId: category ? id(category) : null,
    stock: number(data.get('stock'), 0, 100_000), price: number(data.get('price'), 1, 100_000_000), active: data.get('active') ? 1 : 0,
  };
  const file = data.get('photo');
  const newPhoto = file instanceof File && file.size ? (await upload(file)).key : undefined;
  if (productId) {
    const [updated] = await db().update(products).set({ ...values, ...(newPhoto ? { photo: newPhoto } : {}) }).where(eq(products.id, id(productId))).returning({ id: products.id });
    if (!updated) return fail(404, 'Produk tidak ditemukan.');
  } else await db().insert(products).values({ ...values, photo: newPhoto });
  return context.json({ ok: true });
});
app.get('/api/admin/orders', async (context) => {
  const page = number(context.req.query('page') ?? 1, 1, 100000);
  const rows = await db().select().from(orders).orderBy(desc(orders.createdAt), desc(orders.id)).offset((page - 1) * 50).limit(51);
  return context.json({ rows: rows.slice(0, 50).map(orderView), next: rows.length > 50 });
});
app.post('/api/admin/orders/:id/review', async (context) => {
  const data = await form(context);
  const status = data.get('status');
  const note = text(data.get('note'), 300);
  const reference = text(data.get('reference'), 100).replace(/\s+/g, '').toUpperCase();
  if ((status !== 'approved' && status !== 'rejected') || (status === 'rejected' && !note) || (status === 'approved' && !reference)) return fail(400, 'Isi referensi mutasi QRIS untuk persetujuan atau alasan penolakan.');
  try {
    await db().transaction(async (transaction) => {
      const [order] = await transaction.select().from(orders).where(eq(orders.id, id(context.req.param('id')))).for('update');
      if (!order || order.status !== 'pending' || !order.proof) return fail(409, 'Transaksi ini tidak bisa ditinjau.');
      if (status === 'approved') {
        const [product] = await transaction.update(products).set({ stock: sql`${products.stock} - ${order.quantity}` })
          .where(and(eq(products.id, order.productId), gte(products.stock, order.quantity))).returning({ id: products.id });
        if (!product) return fail(409, 'Stok tidak cukup. Selesaikan dengan pembeli sebelum menyetujui.');
      }
      await transaction.update(orders).set({ status, note, reference: status === 'approved' ? reference : null }).where(eq(orders.id, order.id));
    });
  } catch (error) {
    if ((error as { cause?: { code?: string } }).cause?.code === '23505') return fail(409, 'Referensi pembayaran sudah dipakai.');
    throw error;
  }
  return context.json({ ok: true });
});

const greeting = 'Halo! Saya ZEXX Bot. Saya bisa bantu soal cara bayar, bukti pembayaran, atau status transaksi. Kalau perlu bantuan langsung, pilih “Hubungi admin”.';
function answer(body: string) {
  if (/status|riwayat|nomor|pesanan/i.test(body)) return 'Cek nomor pesanan dan statusnya di Riwayat Transaksi. Bukti yang sudah diunggah akan ditinjau oleh admin.';
  if (/bukti|screenshot|unggah/i.test(body)) return 'Di halaman transaksi, unggah screenshot QRIS dalam format PNG, JPG, atau WebP (maks. 4 MB).';
  if (/bayar|qris/i.test(body)) return 'Saat checkout, pindai QRIS ZEXX STORE, cocokkan nama merchant, masukkan total sesuai pesanan, lalu unggah bukti.';
  return 'Saya belum menemukan jawaban untuk pertanyaan ini. Pilih “Hubungi admin” agar pemilik toko bisa membantu.';
}
async function conversation(threadId: string) {
  const [thread] = await db().select().from(threads).where(eq(threads.id, threadId));
  const history = thread ? await db().select().from(messages).where(eq(messages.threadId, threadId)).orderBy(desc(messages.id)).limit(150) : [];
  return { status: thread?.status ?? 'bot', messages: history.length ? history.reverse().map(messageView) : [{ id: 0, sender: 'bot', body: greeting }] };
}
app.get('/api/chat', async (context) => context.json(await conversation((await account(context)).id)));
app.get('/api/admin/chats', async (context) => context.json(await db().select().from(threads).where(sql`${threads.status} <> 'bot'`).orderBy(desc(threads.updatedAt)).limit(150)));
app.get('/api/admin/chat/:id', async (context) => context.json(await conversation(id(context.req.param('id')))));
app.get('/api/chat/file/:id', async (context) => {
  const user = await account(context);
  const [message] = await db().select().from(messages).where(eq(messages.id, number(context.req.param('id'), 1, 2147483647)));
  if (!message || (!user.isAdmin && message.threadId !== user.id)) return fail(404, 'File tidak ditemukan.');
  return asset(message.attachment, true);
});
async function postMessage(context: Context, user: Identity, replyTo?: string) {
  const data = await form(context);
  const body = text(data.get('body'), 2000);
  const escalate = !replyTo && data.get('escalate') === '1';
  const file = data.get('file');
  const attachment = file instanceof File && file.size ? await upload(file, true) : null;
  if (!body && !attachment && !escalate) return fail(400, 'Isi pesan atau pilih lampiran.');
  const threadId = replyTo || user.id;
  await db().transaction(async (transaction) => {
    if (!replyTo) {
      const fresh = await transaction.insert(threads).values({ id: threadId, buyer: user.email }).onConflictDoNothing().returning({ id: threads.id });
      if (fresh.length) await transaction.insert(messages).values({ threadId, sender: 'bot', body: greeting });
    }
    const [thread] = await transaction.select().from(threads).where(eq(threads.id, threadId)).for('update');
    if (!thread) return fail(404, 'Percakapan tidak ditemukan.');
    if (escalate && thread.status !== 'bot') return;
    await transaction.insert(messages).values({ threadId, sender: replyTo ? 'admin' : 'buyer', body: body || (escalate ? 'Halo, saya ingin berbicara langsung dengan admin.' : ''), attachment: attachment?.key, filename: attachment?.filename });
    if (escalate || (!replyTo && thread.status === 'bot')) await transaction.insert(messages).values({
      threadId, sender: 'bot', body: escalate ? 'Permintaan diteruskan ke admin. Balasan akan tampil di percakapan ini saat admin menjawab.' : answer(body),
    });
    await transaction.update(threads).set({ status: replyTo ? 'live' : escalate ? 'queued' : thread.status, updatedAt: new Date() }).where(eq(threads.id, threadId));
  });
  return context.json(await conversation(threadId));
}
app.post('/api/chat', async (context) => postMessage(context, await account(context)));
app.post('/api/admin/chat/:id', async (context) => postMessage(context, await account(context), id(context.req.param('id'))));

export default (request: Request) => app.fetch(request);
