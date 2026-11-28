// Marketplace moderation: creators and their packs in Firestore.
// Admin rights come from /admins/{email} in Firestore and are enforced by the security rules.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js';
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js';
import { getFirestore, collection, getDocs, doc, updateDoc, deleteDoc, getDoc, serverTimestamp, query, orderBy, limit } from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js';

const app = initializeApp({
  apiKey: 'AIzaSyAwUeXOD28AO9HD6YShosP6CDRO1sSOJpE',
  authDomain: 'gameassets-tr.firebaseapp.com',
  projectId: 'gameassets-tr',
  appId: '1:105397192809:web:102ce9afcd4adf10bd3af8',
});
const auth = getAuth(app);
const db = getFirestore(app);
const SITE = 'https://gameassets.tr';
const STATUS = { active: 'Aktif', restricted: 'Kısıtlı', suspended: 'Askıda', banned: 'Yasaklı' };
const ROLES = { creator: 'Asset üreticisi', developer: 'Oyun geliştiricisi', both: 'İkisi de', player: 'Oyuncu' };
const CATS = { '3d': '3D', '2d': '2D', ui: 'UI', audio: 'Ses', vfx: 'VFX', shaders: 'Shader', fonts: 'Font', tools: 'Araç', games: 'Oyun' };

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids) if (kid !== null && kid !== undefined) n.append(kid);
  return n;
};
const note = (msg) => { $('fb-note').textContent = msg; };

let creators = [];
let packs = [];
let stats = new Map();

$('fb-signin').addEventListener('click', () => signInWithPopup(auth, new GoogleAuthProvider()).catch((e) => note(`Giriş olmadı: ${e.code || e.message}`)));
$('fb-signout').addEventListener('click', () => signOut(auth));
$('cr-filter').addEventListener('input', renderCreators);
$('mp-filter').addEventListener('input', renderPacks);

onAuthStateChanged(auth, async (user) => {
  $('fb-signin').hidden = Boolean(user);
  $('fb-signout').hidden = !user;
  $('fb-user').textContent = user ? user.email : '';
  $('fb-body').hidden = true;
  if (!user) return;
  try {
    const me = await getDoc(doc(db, 'admins', user.email));
    if (!me.exists()) throw new Error('not-admin');
  } catch {
    note('Bu Google hesabı yönetici listesinde değil. Firestore’daki admins koleksiyonuna e-postasıyla bir belge eklenmeli.');
    return;
  }
  note('Değişiklikler birkaç dakika içinde siteye yansır.');
  await load();
  $('fb-body').hidden = false;
});

async function load() {
  const [c, p, s] = await Promise.all([getDocs(collection(db, 'creators')), getDocs(collection(db, 'packs')), getDocs(collection(db, 'stats'))]);
  creators = c.docs.map((d) => ({ id: d.id, ...d.data() }));
  packs = p.docs.map((d) => ({ id: d.id, ...d.data() }));
  stats = new Map(s.docs.map((d) => [d.id, d.data()]));
  renderStats();
  renderCreators();
  renderPacks();
  loadComments();
  loadUsers();
}

async function loadUsers() {
  const snap = await getDocs(collection(db, 'users')).catch(() => null);
  const docs = snap ? snap.docs.map((d) => ({ id: d.id, ...d.data() })) : [];
  docs.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  const count = (r) => docs.filter((u) => u.role === r).length;
  $('us-summary').textContent = docs.length
    ? `${docs.length} üye: ${Object.entries(ROLES).map(([k, v]) => `${v} ${count(k)}`).join(', ')}.`
    : '';
  if (!docs.length) return $('us-rows').replaceChildren(el('tr', {}, el('td', { colspan: '4', class: 'small', text: 'Henüz üye yok.' })));
  const creatorIds = new Set(creators.map((c) => c.id));
  $('us-rows').replaceChildren(...docs.slice(0, 200).map((u) => el('tr', {},
    el('td', { text: ROLES[u.role] || u.role || '' }),
    el('td', { text: u.studio || '' }),
    el('td', { text: creatorIds.has(u.id) ? 'Var' : '' }),
    el('td', { class: 'small', text: u.createdAt?.toDate ? u.createdAt.toDate().toLocaleDateString('tr-TR') : '' }),
  )));
}

async function loadComments() {
  const snap = await getDocs(query(collection(db, 'comments'), orderBy('createdAt', 'desc'), limit(100))).catch(() => null);
  const docs = snap ? snap.docs : [];
  if (!docs.length) return $('cm-rows').replaceChildren(el('tr', {}, el('td', { colspan: '4', class: 'small', text: 'Henüz yorum yok.' })));
  $('cm-rows').replaceChildren(...docs.map((d) => {
    const c = d.data();
    const del = el('button', { class: 'btn btn--sm', type: 'button', text: 'Sil' });
    del.addEventListener('click', async () => {
      if (!confirm('Bu yorum silinsin mi?')) return;
      del.disabled = true;
      try { await deleteDoc(d.ref); loadComments(); } catch (e) { note(`Silinemedi: ${e.code || e.message}`); del.disabled = false; }
    });
    const when = c.createdAt?.toDate ? c.createdAt.toDate().toLocaleString('tr-TR') : '';
    return el('tr', {},
      el('td', {}, el('strong', { text: c.name || 'Üye' }), el('div', { class: 'small', text: String(c.text || '').slice(0, 300) })),
      el('td', {}, el('a', { href: `${SITE}/assets/${c.slug}/#comments`, target: '_blank', rel: 'noopener', text: c.slug })),
      el('td', { class: 'small', text: when }),
      el('td', {}, del),
    );
  }));
}

function renderStats() {
  const live = packs.filter((p) => p.status === 'published' && !p.ownerHidden).length;
  const views = packs.reduce((n, p) => n + (stats.get(p.id)?.v || 0), 0);
  const clicks = packs.reduce((n, p) => n + (stats.get(p.id)?.c || 0), 0);
  const items = [['Üretici', creators.length], ['Yayındaki paket', live], ['Görüntülenme', views], ['Satın al tıklaması', clicks]];
  $('mk-stats').replaceChildren(...items.map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: v.toLocaleString('tr-TR') }))));
}

async function saveCreator(c, data, control) {
  control.disabled = true;
  try {
    await updateDoc(doc(db, 'creators', c.id), { ...data, updatedAt: serverTimestamp() });
    Object.assign(c, data);
    note(`${c.displayName}: kaydedildi.`);
  } catch (e) {
    note(`Kaydedilemedi: ${e.code || e.message}`);
  } finally {
    control.disabled = false;
    renderCreators();
  }
}

function renderCreators() {
  const q = $('cr-filter').value.toLowerCase().trim();
  const list = creators
    .filter((c) => !q || `${c.displayName} ${c.handle} ${c.storeUser || ''}`.toLowerCase().includes(q))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  if (!list.length) return $('cr-rows').replaceChildren(el('tr', {}, el('td', { colspan: '5', class: 'small', text: 'Henüz üretici yok.' })));
  $('cr-rows').replaceChildren(...list.map((c) => {
    const sel = el('select', { 'aria-label': `${c.displayName} durumu` }, ...Object.entries(STATUS).map(([k, v]) => el('option', { value: k, text: v })));
    sel.value = c.status || 'active';
    sel.addEventListener('change', () => {
      if (sel.value === 'banned' && !confirm(`${c.displayName} yasaklansın mı? Paketleri gizlenir ve hesabı devre dışı kalır.`)) { sel.value = c.status; return; }
      saveCreator(c, { status: sel.value }, sel);
    });
    const feat = el('input', { type: 'checkbox', 'aria-label': `${c.displayName} haftanın üreticisi olsun` });
    feat.checked = Boolean(c.featured);
    feat.addEventListener('change', () => saveCreator(c, { featured: feat.checked }, feat));
    const n = packs.filter((p) => p.ownerUid === c.id).length;
    return el('tr', { class: c.status === 'active' ? '' : 'row-hidden' },
      el('td', {}, el('a', { href: `${SITE}/creators/${c.handle}/`, target: '_blank', rel: 'noopener', text: c.displayName }), el('div', { class: 'small', text: `@${c.handle}` })),
      el('td', { text: c.verified ? `${c.storeUser}.itch.io` : 'Doğrulanmadı' }),
      el('td', { text: String(n) }),
      el('td', {}, sel),
      el('td', {}, feat),
    );
  }));
}

function renderPacks() {
  const q = $('mp-filter').value.toLowerCase().trim();
  const list = packs
    .filter((p) => !q || `${p.title} ${p.creatorName} ${p.creatorHandle} ${p.id}`.toLowerCase().includes(q))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  if (!list.length) return $('mp-rows').replaceChildren(el('tr', {}, el('td', { colspan: '6', class: 'small', text: 'Henüz üretici paketi yok.' })));
  $('mp-rows').replaceChildren(...list.map((p) => {
    const s = stats.get(p.id) || {};
    const hiddenByAdmin = p.status !== 'published';
    const state = hiddenByAdmin ? 'Admin gizledi' : p.ownerHidden ? 'Üretici gizledi' : p.storeMissing ? 'Mağazada yok' : 'Yayında';
    const toggle = el('button', { class: 'btn btn--sm', type: 'button', text: hiddenByAdmin ? 'Göster' : 'Gizle' });
    toggle.addEventListener('click', async () => {
      toggle.disabled = true;
      try {
        const status = hiddenByAdmin ? 'published' : 'hidden';
        await updateDoc(doc(db, 'packs', p.id), { status, updatedAt: serverTimestamp() });
        p.status = status;
        note(`${p.title}: ${status === 'published' ? 'yayına alındı' : 'gizlendi'}.`);
      } catch (e) { note(`Olmadı: ${e.code || e.message}`); }
      renderPacks(); renderStats();
    });
    const del = el('button', { class: 'btn btn--sm', type: 'button', text: 'Sil' });
    del.addEventListener('click', async () => {
      if (!confirm(`“${p.title}” siteden kalıcı olarak silinsin mi? Üreticinin mağaza sayfası etkilenmez.`)) return;
      del.disabled = true;
      try {
        await deleteDoc(doc(db, 'packs', p.id));
        packs = packs.filter((x) => x !== p);
        note(`${p.title}: silindi.`);
      } catch (e) { note(`Silinemedi: ${e.code || e.message}`); del.disabled = false; }
      renderPacks(); renderStats(); renderCreators();
    });
    return el('tr', { class: state === 'Yayında' ? '' : 'row-hidden' },
      el('td', {}, el('img', { class: 'thumb', src: p.cover?.sm || '', alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' }), el('a', { href: `${SITE}/assets/${p.id}/`, target: '_blank', rel: 'noopener', text: p.title }), el('div', { class: 'small', text: `${CATS[p.category] || p.category} · ${p.free ? 'Ücretsiz' : p.price}` })),
      el('td', { text: p.creatorName || p.creatorHandle }),
      el('td', { text: String(s.v || 0) }),
      el('td', { text: String(s.c || 0) }),
      el('td', { text: state }),
      el('td', {}, el('div', { class: 'row' }, toggle, del)),
    );
  }));
}
