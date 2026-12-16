import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase-config.js';
import { DEFAULT_SITE_SETTINGS, mergeSiteSettings } from './default-content.js';

async function loadCreateClient() {
  for (const url of [
    'https://esm.sh/@supabase/supabase-js@2',
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm',
  ]) {
    try {
      const mod = await import(url);
      if (typeof mod.createClient === 'function') return mod.createClient;
    } catch {
      // Coba CDN cadangan
    }
  }
  return null;
}

const $ = (selector) => document.querySelector(selector);
const configNotice = $('#config-notice');
const fileNotice = $('#file-protocol-notice');
const migrationNotice = $('#migration-notice');
const adminRoleNotice = $('#admin-role-notice');
const dbStatusPill = $('#db-status-pill');
const loginPanel = $('#login-panel');
const editorPanel = $('#editor-panel');
const logoutButton = $('#logout-button');
const userEmailLabel = $('#admin-user-email');
const statusBox = $('#status');
const form = $('#content-form');
const clientReady = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let supabase;
let currentUser = null;
let loadedForUserId = null;
let editingId = null;
let editingPublishedAt = null;
let existingImageUrl = '';
let allItems = [];
let activeItemFilter = 'all';
let siteSettings = structuredClone(DEFAULT_SITE_SETTINGS);

const escapeHtml = (value = '') =>
  String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));

const message = (text, isError = false) => {
  statusBox.innerHTML = isError
    ? escapeHtml(text)
    : `${escapeHtml(text)} <a href="./index.html" target="_blank" rel="noopener" class="ml-2 font-bold underline">Lihat Web Utama ↗</a>`;
  statusBox.className = `mb-6 rounded-2xl border px-4 py-3 text-sm font-medium ${
    isError ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800'
  }`;
  statusBox.hidden = false;
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

const normalizeUrl = (value) => {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|\.\.?\/|\/)/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
};

const formatSupabaseError = (err, fallback) => {
  const raw = err?.message || '';
  if (/row-level security|42501/i.test(raw)) {
    return 'Ditolak Supabase (RLS): pastikan email akunmu sudah didaftarkan di tabel public.cms_admins.';
  }
  if (/site_settings|42P01|PGRST205/i.test(raw)) {
    return 'Tabel site_settings belum ada di Supabase. Jalankan ulang html/supabase-schema.sql di SQL Editor.';
  }
  return raw || fallback;
};

if (window.location.protocol === 'file:') {
  fileNotice.hidden = false;
}

if (!clientReady) {
  configNotice.hidden = false;
  loginPanel.hidden = true;
}

const initPromise = (async () => {
  if (!clientReady) return null;
  const createClient = await loadCreateClient();
  if (!createClient) {
    message('Gagal memuat library Supabase dari internet. Periksa koneksi internet lalu muat ulang halaman.', true);
    loginPanel.hidden = true;
    return null;
  }
  supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  supabase.auth.onAuthStateChange((_event, session) => {
    void setSession(session);
  });
  const { data: { session } } = await supabase.auth.getSession();
  await setSession(session);
  return supabase;
})();

async function setSession(session) {
  currentUser = session?.user || null;
  loginPanel.hidden = Boolean(currentUser);
  editorPanel.hidden = !currentUser;
  logoutButton.hidden = !currentUser;
  userEmailLabel.textContent = currentUser
    ? `Login sebagai: ${currentUser.email}`
    : 'Kelola seluruh isi website utama, berita, pengumuman, dan galeri';
  if (!currentUser) {
    loadedForUserId = null;
    adminRoleNotice.hidden = true;
    dbStatusPill.classList.add('hidden');
    return;
  }
  if (loadedForUserId === currentUser.id) return;
  loadedForUserId = currentUser.id;
  adminRoleNotice.hidden = true;
  dbStatusPill.classList.add('hidden');
  const [isAdmin, , settingsOk] = await Promise.all([verifyAdminRole(), loadItems(), loadSiteSettings()]);
  if (isAdmin && settingsOk) {
    dbStatusPill.classList.remove('hidden');
  }
}

async function verifyAdminRole() {
  const { data, error } = await supabase
    .from('cms_admins')
    .select('user_id')
    .eq('user_id', currentUser.id)
    .maybeSingle();
  if (error || !data) {
    adminRoleNotice.innerHTML = `<strong>Akun belum terdaftar sebagai admin CMS:</strong> Email <code>${escapeHtml(currentUser.email || '')}</code> belum ada di tabel <code>public.cms_admins</code>, sehingga tombol Tambah/Edit akan ditolak Supabase. Jalankan query ini di <strong>Supabase SQL Editor</strong>:<br><code class="mt-2 block rounded-lg bg-white/80 p-2 text-xs text-slate-900">insert into public.cms_admins (user_id) select id from auth.users where email = '${escapeHtml(currentUser.email || '')}' on conflict (user_id) do nothing;</code>`;
    adminRoleNotice.hidden = false;
    return false;
  }
  return true;
}

// ---------- LOGIN / LOGOUT ----------
$('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const client = supabase || (await initPromise);
    if (!client) {
      message('Koneksi Supabase belum siap. Coba muat ulang halaman.', true);
      return;
    }
    const { error } = await client.auth.signInWithPassword({
      email: $('#login-email').value.trim(),
      password: $('#login-password').value,
    });
    if (error) {
      message(`Login gagal: ${error.message}`, true);
    } else {
      statusBox.hidden = true;
    }
  } catch (err) {
    message(`Login error: ${err?.message || 'Gagal menghubungi Supabase.'}`, true);
  } finally {
    button.disabled = false;
  }
});

logoutButton.addEventListener('click', async () => {
  await supabase.auth.signOut();
  message('Kamu sudah keluar dari dashboard admin.');
});

// ---------- TOP TABS & SUBTABS ----------
document.querySelectorAll('[data-admin-tab]').forEach((tab) => {
  tab.addEventListener('click', () => {
    const target = tab.dataset.adminTab;
    $('#tab-site').hidden = target !== 'site';
    $('#tab-items').hidden = target !== 'items';
    document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      const active = btn === tab;
      btn.className = active
        ? 'flex-1 rounded-xl bg-pondok-primary px-4 py-2.5 text-sm font-bold text-white shadow-sm transition'
        : 'flex-1 rounded-xl px-4 py-2.5 text-sm font-bold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900';
    });
  });
});

const subtabForms = {
  'hero-profil': '#form-hero-profil',
  'visi-misi': '#form-visi-misi',
  program: '#form-program',
  jadwal: '#form-jadwal',
  fasilitas: '#form-fasilitas',
  'psb-footer': '#form-psb-footer',
};
document.querySelectorAll('[data-site-subtab]').forEach((tab) => {
  tab.addEventListener('click', () => {
    const target = tab.dataset.siteSubtab;
    Object.entries(subtabForms).forEach(([key, sel]) => {
      $(sel).hidden = key !== target;
    });
    document.querySelectorAll('[data-site-subtab]').forEach((btn) => {
      const active = btn === tab;
      btn.className = active
        ? 'rounded-xl bg-emerald-100 px-3.5 py-2 text-xs font-bold text-pondok-dark'
        : 'rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50';
    });
  });
});

// ---------- UPLOAD HELPER ----------
async function uploadImageToStorage(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Format foto harus JPG, PNG, atau WebP.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Ukuran foto maksimal 5 MB.');
  }
  const safeName = file.name.toLowerCase().replace(/[^a-z0-9.-]+/g, '-');
  const path = `${currentUser.id}/${Date.now()}-${safeName}`;
  const { error: uploadError } = await supabase.storage
    .from('site-media')
    .upload(path, file, { upsert: false, contentType: file.type });
  if (uploadError) throw uploadError;
  return supabase.storage.from('site-media').getPublicUrl(path).data.publicUrl;
}

// ---------- SITE SETTINGS LOAD & POPULATE ----------
async function loadSiteSettings() {
  const { data, error } = await supabase.from('site_settings').select('key,data');
  if (error) {
    migrationNotice.hidden = false;
    populateSiteForms(siteSettings);
    return false;
  }
  migrationNotice.hidden = true;
  siteSettings = mergeSiteSettings(data || []);
  populateSiteForms(siteSettings);
  return true;
}

function populateSiteForms(s) {
  // 1. Hero & Profil
  $('#hero-badge').value = s.hero.badge;
  $('#hero-arabic').value = s.hero.arabic_title;
  $('#hero-title-prefix').value = s.hero.title_prefix;
  $('#hero-title-highlight').value = s.hero.title_highlight;
  $('#hero-tagline').value = s.hero.tagline;
  $('#hero-description').value = s.hero.description;
  $('#hero-location').value = s.hero.location_label;
  $('#hero-maps-url').value = s.hero.maps_url;

  $('#hero-stats-editor').innerHTML = (s.hero.stats || [])
    .map(
      (st) => `
      <div data-stat-row class="grid gap-1.5 rounded-xl border border-slate-200 bg-white p-3">
        <input data-field="label" value="${escapeHtml(st.label)}" placeholder="Angka/Judul" class="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold" />
        <input data-field="sub" value="${escapeHtml(st.sub)}" placeholder="Keterangan" class="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
      </div>`,
    )
    .join('');

  $('#hero-summary-editor').innerHTML = (s.hero.program_summary || [])
    .map(
      (row) => `
      <div data-summary-row class="grid gap-2 rounded-xl border border-slate-200 bg-white p-2.5 sm:grid-cols-12">
        <input data-field="code" value="${escapeHtml(row.code)}" placeholder="MTW" class="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold sm:col-span-2" />
        <input data-field="title" value="${escapeHtml(row.title)}" placeholder="Judul program" class="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold sm:col-span-4" />
        <input data-field="desc" value="${escapeHtml(row.desc)}" placeholder="Keterangan" class="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs sm:col-span-6" />
      </div>`,
    )
    .join('');

  $('#profil-badge').value = s.profil.badge;
  $('#profil-heading').value = s.profil.heading;
  $('#profil-paragraphs-input').value = (s.profil.paragraphs || []).join('\n');
  $('#id-nama-pondok').value = s.profil.identitas.nama_pondok;
  $('#id-nama-arab').value = s.profil.identitas.nama_arab;
  $('#id-naungan').value = s.profil.identitas.naungan;
  $('#id-pimpinan').value = s.profil.identitas.pimpinan;
  $('#id-tahun').value = s.profil.identitas.tahun_berdiri;
  $('#id-jenjang').value = s.profil.identitas.jenjang;
  $('#id-alamat').value = s.profil.identitas.alamat;

  // 2. Visi, Misi & Pillars
  $('#visi-text').value = s.visi_misi.visi;
  $('#misi-list-input').value = (s.visi_misi.misi || []).join('\n');
  $('#pillars-heading').value = s.visi_misi.pillars_heading;
  $('#pillars-subtitle').value = s.visi_misi.pillars_subtitle;
  $('#pillars-editor').innerHTML = (s.visi_misi.pillars || [])
    .map(
      (p) => `
      <div data-pillar-row class="grid gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
        <input data-field="title" value="${escapeHtml(p.title)}" placeholder="Judul Nilai" class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold" />
        <textarea data-field="desc" rows="2" placeholder="Penjelasan..." class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs">${escapeHtml(p.desc)}</textarea>
      </div>`,
    )
    .join('');

  // 3. Program & Kurikulum
  $('#program-badge').value = s.program.badge;
  $('#program-heading').value = s.program.heading;
  $('#program-subtitle').value = s.program.subtitle;
  $('#jenjang-editor').innerHTML = (s.program.jenjang_cards || [])
    .map(
      (j) => `
      <div data-jenjang-row class="grid gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
        <input data-field="badge" value="${escapeHtml(j.badge)}" placeholder="Badge Jenjang" class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold" />
        <input data-field="tag" value="${escapeHtml(j.tag)}" placeholder="Tag Samping" class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs" />
        <input data-field="title" value="${escapeHtml(j.title)}" placeholder="Nama Jenjang" class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold sm:col-span-2" />
        <textarea data-field="desc" rows="2" placeholder="Deskripsi" class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:col-span-2">${escapeHtml(j.desc)}</textarea>
        <input data-field="note" value="${escapeHtml(j.note)}" placeholder="Catatan bawah kartu" class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:col-span-2" />
      </div>`,
    )
    .join('');

  $('#kurikulum-editor').innerHTML = (s.program.kurikulum_cards || [])
    .map(
      (k) => `
      <div data-kurikulum-row class="grid gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <input data-field="tag" value="${escapeHtml(k.tag)}" placeholder="Kategori" class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold" />
        <input data-field="title" value="${escapeHtml(k.title)}" placeholder="Judul Kartu" class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold" />
        <textarea data-field="items" rows="5" placeholder="Satu poin per baris" class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs leading-relaxed">${escapeHtml((k.items || []).join('\n'))}</textarea>
      </div>`,
    )
    .join('');

  // 4. Jadwal
  $('#jadwal-putra-title').value = s.jadwal.putra_title;
  $('#jadwal-putra-badge').value = s.jadwal.putra_badge;
  $('#jadwal-putri-title').value = s.jadwal.putri_title;
  $('#jadwal-putri-badge').value = s.jadwal.putri_badge;
  renderScheduleEditor('#jadwal-putra-editor', s.jadwal.putra);
  renderScheduleEditor('#jadwal-putri-editor', s.jadwal.putri);
  $('#jadwal-catatan').value = s.jadwal.catatan;

  // 5. Fasilitas
  $('#fasilitas-badge').value = s.fasilitas.badge;
  $('#fasilitas-heading').value = s.fasilitas.heading;
  $('#fasilitas-subtitle').value = s.fasilitas.subtitle;
  $('#fasilitas-cards-editor').innerHTML = (s.fasilitas.cards || [])
    .map(
      (c) => `
      <div data-fac-card-row class="grid gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
        <input data-field="title" value="${escapeHtml(c.title)}" placeholder="Nama Fasilitas" class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold" />
        <textarea data-field="desc" rows="2" placeholder="Keterangan..." class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs">${escapeHtml(c.desc)}</textarea>
      </div>`,
    )
    .join('');
  renderFacilityPhotosEditor(s.fasilitas.photos || []);

  // 6. PSB & Footer
  $('#psb-badge').value = s.psb.badge;
  $('#psb-heading').value = s.psb.heading;
  $('#psb-description').value = s.psb.description;
  $('#psb-form-label').value = s.psb.form_label;
  $('#psb-form-url').value = s.psb.form_url;
  $('#psb-contact-display').value = s.psb.contact_display;
  $('#psb-wa-number').value = s.psb.whatsapp_number;

  if (s.psb.posters?.mti) $('#poster-preview-mti').src = s.psb.posters.mti;
  if (s.psb.posters?.['mtw-putra']) $('#poster-preview-mtw-putra').src = s.psb.posters['mtw-putra'];
  if (s.psb.posters?.['mtw-putri']) $('#poster-preview-mtw-putri').src = s.psb.posters['mtw-putri'];
  if (s.psb.posters?.['mta-putra']) $('#poster-preview-mta-putra').src = s.psb.posters['mta-putra'];

  $('#footer-tagline').value = s.footer.tagline;
  $('#footer-alamat').value = s.footer.alamat;
  $('#footer-wa-display').value = s.footer.whatsapp_display;
  $('#footer-pimpinan').value = s.footer.pimpinan;
}

// ---------- FACILITY PHOTOS EDITOR ----------
function facilityPhotoRowHtml(photo = { title: '', alt: '', url: '' }) {
  return `
    <div data-fac-photo-row class="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
      ${photo.url ? `<img src="${escapeHtml(photo.url)}" alt="" class="h-14 w-16 shrink-0 rounded-xl border border-slate-200 object-cover" />` : '<div class="flex h-14 w-16 shrink-0 items-center justify-center rounded-xl bg-slate-200 text-[10px] font-bold text-slate-500">Baru</div>'}
      <div class="grid flex-1 gap-1.5">
        <input data-field="url" type="hidden" value="${escapeHtml(photo.url)}" />
        <input data-field="title" value="${escapeHtml(photo.title)}" placeholder="Judul Foto (mis. Mushalla)" class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold" />
        <input data-field="file" type="file" accept="image/jpeg,image/png,image/webp" class="text-[11px]" />
      </div>
      <button type="button" data-remove-fac-photo class="rounded-lg border border-red-200 bg-white px-2 py-1 text-xs font-bold text-red-600 hover:bg-red-50">✕</button>
    </div>`;
}

function renderFacilityPhotosEditor(photos) {
  const container = $('#fasilitas-photos-editor');
  container.innerHTML = photos.map((p) => facilityPhotoRowHtml(p)).join('');
  container.querySelectorAll('[data-remove-fac-photo]').forEach((btn) => {
    btn.addEventListener('click', () => btn.closest('[data-fac-photo-row]').remove());
  });
}

$('#add-fasilitas-photo').addEventListener('click', () => {
  $('#fasilitas-photos-editor').insertAdjacentHTML('beforeend', facilityPhotoRowHtml());
  $('#fasilitas-photos-editor').lastElementChild
    .querySelector('[data-remove-fac-photo]')
    .addEventListener('click', (e) => e.currentTarget.closest('[data-fac-photo-row]').remove());
});

// ---------- SCHEDULE EDITOR ----------
function renderScheduleEditor(containerSelector, rows = []) {
  const container = $(containerSelector);
  container.innerHTML = rows.map((row) => scheduleRowHtml(row)).join('');
  container.querySelectorAll('[data-remove-row]').forEach((btn) => {
    btn.addEventListener('click', () => btn.closest('[data-schedule-row]').remove());
  });
}

function scheduleRowHtml(row = { time: '', activity: '', highlight: false }) {
  const hl = row.highlight === 'amber' ? 'amber' : row.highlight ? 'emerald' : 'none';
  return `
    <div data-schedule-row class="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 sm:grid-cols-12 sm:items-center">
      <input data-field="time" value="${escapeHtml(row.time)}" placeholder="07.30 – 12.00" class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold sm:col-span-3" />
      <input data-field="activity" value="${escapeHtml(row.activity)}" placeholder="Nama kegiatan..." class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-6" />
      <select data-field="highlight" class="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs sm:col-span-2">
        <option value="none" ${hl === 'none' ? 'selected' : ''}>Normal</option>
        <option value="emerald" ${hl === 'emerald' ? 'selected' : ''}>Sorot Hijau</option>
        <option value="amber" ${hl === 'amber' ? 'selected' : ''}>Sorot Emas</option>
      </select>
      <button type="button" data-remove-row class="rounded-lg border border-red-200 bg-white px-2 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 sm:col-span-1">✕</button>
    </div>`;
}

function collectScheduleRows(containerSelector) {
  return Array.from($(containerSelector).querySelectorAll('[data-schedule-row]'))
    .map((rowEl) => {
      const time = rowEl.querySelector('[data-field="time"]').value.trim();
      const activity = rowEl.querySelector('[data-field="activity"]').value.trim();
      const hl = rowEl.querySelector('[data-field="highlight"]').value;
      return {
        time,
        activity,
        highlight: hl === 'amber' ? 'amber' : hl === 'emerald',
      };
    })
    .filter((r) => r.time || r.activity);
}

$('#add-putra-row').addEventListener('click', () => {
  $('#jadwal-putra-editor').insertAdjacentHTML('beforeend', scheduleRowHtml());
  $('#jadwal-putra-editor').lastElementChild
    .querySelector('[data-remove-row]')
    .addEventListener('click', (e) => e.currentTarget.closest('[data-schedule-row]').remove());
});
$('#add-putri-row').addEventListener('click', () => {
  $('#jadwal-putri-editor').insertAdjacentHTML('beforeend', scheduleRowHtml());
  $('#jadwal-putri-editor').lastElementChild
    .querySelector('[data-remove-row]')
    .addEventListener('click', (e) => e.currentTarget.closest('[data-schedule-row]').remove());
});

// ---------- SAVE SITE SETTINGS HANDLERS ----------
async function saveSiteSettingKeys(entries) {
  const rows = entries.map(([key, data]) => ({
    key,
    data,
    updated_at: new Date().toISOString(),
  }));
  const { error } = await supabase.from('site_settings').upsert(rows, { onConflict: 'key' });
  if (error) throw error;
  for (const [key, data] of entries) {
    siteSettings[key] = data;
  }
}

$('#form-hero-profil').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.currentTarget.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    const stats = Array.from($('#hero-stats-editor').querySelectorAll('[data-stat-row]')).map((el) => ({
      label: el.querySelector('[data-field="label"]').value.trim(),
      sub: el.querySelector('[data-field="sub"]').value.trim(),
    }));
    const program_summary = Array.from($('#hero-summary-editor').querySelectorAll('[data-summary-row]')).map((el) => ({
      code: el.querySelector('[data-field="code"]').value.trim(),
      title: el.querySelector('[data-field="title"]').value.trim(),
      desc: el.querySelector('[data-field="desc"]').value.trim(),
    }));
    const heroData = {
      badge: $('#hero-badge').value.trim(),
      arabic_title: $('#hero-arabic').value.trim(),
      title_prefix: $('#hero-title-prefix').value.trim(),
      title_highlight: $('#hero-title-highlight').value.trim(),
      tagline: $('#hero-tagline').value.trim(),
      description: $('#hero-description').value.trim(),
      location_label: $('#hero-location').value.trim(),
      maps_url: normalizeUrl($('#hero-maps-url').value),
      stats,
      program_summary,
    };
    const profilData = {
      badge: $('#profil-badge').value.trim(),
      heading: $('#profil-heading').value.trim(),
      paragraphs: $('#profil-paragraphs-input')
        .value.split(/\n+/)
        .map((p) => p.trim())
        .filter(Boolean),
      identitas: {
        nama_pondok: $('#id-nama-pondok').value.trim(),
        nama_arab: $('#id-nama-arab').value.trim(),
        naungan: $('#id-naungan').value.trim(),
        pimpinan: $('#id-pimpinan').value.trim(),
        tahun_berdiri: $('#id-tahun').value.trim(),
        jenjang: $('#id-jenjang').value.trim(),
        alamat: $('#id-alamat').value.trim(),
      },
    };
    await saveSiteSettingKeys([
      ['hero', heroData],
      ['profil', profilData],
    ]);
    message('Beranda & Profil berhasil disimpan!');
  } catch (err) {
    message(formatSupabaseError(err, 'Gagal menyimpan Beranda & Profil.'), true);
  } finally {
    btn.disabled = false;
  }
});

$('#form-visi-misi').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.currentTarget.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    const pillars = Array.from($('#pillars-editor').querySelectorAll('[data-pillar-row]')).map((el) => ({
      title: el.querySelector('[data-field="title"]').value.trim(),
      desc: el.querySelector('[data-field="desc"]').value.trim(),
    }));
    const visiMisiData = {
      visi: $('#visi-text').value.trim(),
      misi: $('#misi-list-input')
        .value.split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
      pillars_heading: $('#pillars-heading').value.trim(),
      pillars_subtitle: $('#pillars-subtitle').value.trim(),
      pillars,
    };
    await saveSiteSettingKeys([['visi_misi', visiMisiData]]);
    message('Visi, Misi & Nilai Pendidikan berhasil disimpan!');
  } catch (err) {
    message(formatSupabaseError(err, 'Gagal menyimpan Visi & Misi.'), true);
  } finally {
    btn.disabled = false;
  }
});

$('#form-program').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.currentTarget.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    const jenjang_cards = Array.from($('#jenjang-editor').querySelectorAll('[data-jenjang-row]')).map((el) => ({
      badge: el.querySelector('[data-field="badge"]').value.trim(),
      tag: el.querySelector('[data-field="tag"]').value.trim(),
      title: el.querySelector('[data-field="title"]').value.trim(),
      desc: el.querySelector('[data-field="desc"]').value.trim(),
      note: el.querySelector('[data-field="note"]').value.trim(),
    }));
    const kurikulum_cards = Array.from($('#kurikulum-editor').querySelectorAll('[data-kurikulum-row]')).map((el) => ({
      tag: el.querySelector('[data-field="tag"]').value.trim(),
      title: el.querySelector('[data-field="title"]').value.trim(),
      items: el
        .querySelector('[data-field="items"]')
        .value.split('\n')
        .map((i) => i.trim())
        .filter(Boolean),
    }));
    const programData = {
      badge: $('#program-badge').value.trim(),
      heading: $('#program-heading').value.trim(),
      subtitle: $('#program-subtitle').value.trim(),
      jenjang_cards,
      kurikulum_cards,
    };
    await saveSiteSettingKeys([['program', programData]]);
    message('Program & Kurikulum berhasil disimpan!');
  } catch (err) {
    message(formatSupabaseError(err, 'Gagal menyimpan Program & Kurikulum.'), true);
  } finally {
    btn.disabled = false;
  }
});

$('#form-jadwal').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.currentTarget.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    const jadwalData = {
      putra_title: $('#jadwal-putra-title').value.trim(),
      putra_badge: $('#jadwal-putra-badge').value.trim(),
      putra: collectScheduleRows('#jadwal-putra-editor'),
      putri_title: $('#jadwal-putri-title').value.trim(),
      putri_badge: $('#jadwal-putri-badge').value.trim(),
      putri: collectScheduleRows('#jadwal-putri-editor'),
      catatan: $('#jadwal-catatan').value.trim(),
    };
    await saveSiteSettingKeys([['jadwal', jadwalData]]);
    message('Jadwal Santri berhasil disimpan!');
  } catch (err) {
    message(formatSupabaseError(err, 'Gagal menyimpan Jadwal Santri.'), true);
  } finally {
    btn.disabled = false;
  }
});

$('#form-fasilitas').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.currentTarget.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    const cards = Array.from($('#fasilitas-cards-editor').querySelectorAll('[data-fac-card-row]')).map((el) => ({
      title: el.querySelector('[data-field="title"]').value.trim(),
      desc: el.querySelector('[data-field="desc"]').value.trim(),
    }));
    const photoRows = Array.from($('#fasilitas-photos-editor').querySelectorAll('[data-fac-photo-row]'));
    const photos = [];
    for (const rowEl of photoRows) {
      const title = rowEl.querySelector('[data-field="title"]').value.trim();
      let url = rowEl.querySelector('[data-field="url"]').value.trim();
      const file = rowEl.querySelector('[data-field="file"]').files[0];
      if (file) {
        url = await uploadImageToStorage(file);
      }
      if (url) {
        photos.push({ title: title || 'Fasilitas Pondok', alt: title || 'Fasilitas Darul Ilmi', url });
      }
    }
    const fasilitasData = {
      badge: $('#fasilitas-badge').value.trim(),
      heading: $('#fasilitas-heading').value.trim(),
      subtitle: $('#fasilitas-subtitle').value.trim(),
      cards,
      photos,
    };
    await saveSiteSettingKeys([['fasilitas', fasilitasData]]);
    renderFacilityPhotosEditor(photos);
    message('Fasilitas & Foto berhasil disimpan!');
  } catch (err) {
    message(formatSupabaseError(err, 'Gagal menyimpan Fasilitas & Foto.'), true);
  } finally {
    btn.disabled = false;
  }
});

$('#form-psb-footer').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#save-psb-footer');
  btn.disabled = true;
  try {
    const posters = { ...(siteSettings.psb?.posters || DEFAULT_SITE_SETTINGS.psb.posters) };
    const posterInputs = [
      ['mti', '#poster-file-mti', '#poster-preview-mti'],
      ['mtw-putra', '#poster-file-mtw-putra', '#poster-preview-mtw-putra'],
      ['mtw-putri', '#poster-file-mtw-putri', '#poster-preview-mtw-putri'],
      ['mta-putra', '#poster-file-mta-putra', '#poster-preview-mta-putra'],
    ];
    for (const [key, fileSel, previewSel] of posterInputs) {
      const file = $(fileSel).files[0];
      if (file) {
        posters[key] = await uploadImageToStorage(file);
        $(previewSel).src = posters[key];
        $(fileSel).value = '';
      }
    }

    const psbData = {
      badge: $('#psb-badge').value.trim(),
      heading: $('#psb-heading').value.trim(),
      description: $('#psb-description').value.trim(),
      form_label: $('#psb-form-label').value.trim(),
      form_url: normalizeUrl($('#psb-form-url').value),
      contact_display: $('#psb-contact-display').value.trim(),
      whatsapp_number: $('#psb-wa-number').value.trim(),
      posters,
    };
    const footerData = {
      tagline: $('#footer-tagline').value.trim(),
      alamat: $('#footer-alamat').value.trim(),
      whatsapp_display: $('#footer-wa-display').value.trim(),
      pimpinan: $('#footer-pimpinan').value.trim(),
    };
    await saveSiteSettingKeys([
      ['psb', psbData],
      ['footer', footerData],
    ]);
    message('Info PSB, Poster & Footer berhasil disimpan!');
  } catch (err) {
    message(formatSupabaseError(err, 'Gagal menyimpan Info PSB & Footer.'), true);
  } finally {
    btn.disabled = false;
  }
});

// ---------- CMS ITEMS (BERITA, PENGUMUMAN, GALERI) ----------
$('#new-item').addEventListener('click', resetForm);
$('#cancel-edit').addEventListener('click', resetForm);
$('#remove-image-btn').addEventListener('click', () => {
  existingImageUrl = '';
  $('#image-file').value = '';
  $('#image-preview-box').hidden = true;
});

document.querySelectorAll('[data-item-filter]').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeItemFilter = btn.dataset.itemFilter;
    document.querySelectorAll('[data-item-filter]').forEach((b) => {
      b.className =
        b === btn
          ? 'rounded-lg bg-pondok-primary px-3 py-1.5 text-white'
          : 'rounded-lg px-3 py-1.5 text-slate-600';
    });
    renderItemsList();
  });
});

async function loadItems() {
  const { data, error } = await supabase
    .from('cms_items')
    .select('id,kind,title,status,published_at,updated_at,image_url')
    .order('updated_at', { ascending: false });
  if (error) {
    return message(formatSupabaseError(error, 'Gagal memuat konten.'), true);
  }
  allItems = data || [];
  renderItemsList();
}

function renderItemsList() {
  const list = activeItemFilter === 'all' ? allItems : allItems.filter((item) => item.kind === activeItemFilter);
  const container = $('#content-list');
  container.innerHTML = list.length
    ? list
        .map((item) => {
          const isPublished = item.status === 'published';
          const badgeClass = isPublished
            ? 'bg-emerald-100 text-emerald-800'
            : 'bg-amber-100 text-amber-800';
          const statusLabel = isPublished ? 'Terbit · Tampil di Web' : 'Draf · Belum Tampil';
          return `
          <article class="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div class="flex min-w-0 items-center gap-3.5">
              ${
                item.image_url
                  ? `<img src="${escapeHtml(item.image_url)}" alt="" class="h-14 w-14 shrink-0 rounded-xl object-cover">`
                  : '<div class="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-bold text-slate-400">Teks</div>'
              }
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-xs font-bold uppercase tracking-wide text-pondok-primary">${escapeHtml(item.kind)}</span>
                  <span class="rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeClass}">${statusLabel}</span>
                </div>
                <h3 class="mt-1 truncate font-bold text-slate-900">${escapeHtml(item.title)}</h3>
              </div>
            </div>
            <div class="flex flex-wrap gap-2">
              <button data-toggle="${item.id}" type="button" class="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-pondok-primary hover:bg-emerald-100">
                ${isPublished ? 'Jadikan Draf' : 'Terbitkan Sekarang'}
              </button>
              <button data-edit="${item.id}" type="button" class="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Edit</button>
              <button data-delete="${item.id}" type="button" class="rounded-xl border border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50">Hapus</button>
            </div>
          </article>`;
        })
        .join('')
    : '<p class="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Belum ada konten. Buat konten baru lewat form di atas.</p>';

  container.querySelectorAll('[data-toggle]').forEach((btn) =>
    btn.addEventListener('click', () => togglePublish(btn.dataset.toggle)),
  );
  container.querySelectorAll('[data-edit]').forEach((btn) =>
    btn.addEventListener('click', () => editItem(btn.dataset.edit)),
  );
  container.querySelectorAll('[data-delete]').forEach((btn) =>
    btn.addEventListener('click', () => deleteItem(btn.dataset.delete)),
  );
}

async function togglePublish(id) {
  const item = allItems.find((i) => i.id === id);
  if (!item) return;
  const nextStatus = item.status === 'published' ? 'draft' : 'published';
  const payload = {
    status: nextStatus,
    published_at: nextStatus === 'published' ? item.published_at || new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from('cms_items').update(payload).eq('id', id);
  if (error) return message(formatSupabaseError(error, 'Gagal mengubah status konten.'), true);
  message(nextStatus === 'published' ? 'Konten diterbitkan dan sekarang tampil di web utama!' : 'Konten dipindahkan ke Draf.');
  await loadItems();
}

async function editItem(id) {
  const { data, error } = await supabase.from('cms_items').select('*').eq('id', id).single();
  if (error) return message(formatSupabaseError(error, 'Konten gagal dibuka.'), true);
  editingId = data.id;
  editingPublishedAt = data.published_at;
  existingImageUrl = data.image_url || '';
  $('#image-file').value = '';
  $('#kind').value = data.kind;
  $('#title').value = data.title;
  $('#excerpt').value = data.excerpt || '';
  $('#body').value = data.body || '';
  $('#content-status').value = data.status;

  if (existingImageUrl) {
    $('#image-preview-thumb').src = existingImageUrl;
    $('#current-image').textContent = 'Foto saat ini tersimpan.';
    $('#image-preview-box').hidden = false;
  } else {
    $('#image-preview-box').hidden = true;
  }
  $('#form-title').textContent = 'Edit Konten';
  $('#cancel-edit').hidden = false;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetForm() {
  editingId = null;
  editingPublishedAt = null;
  existingImageUrl = '';
  form.reset();
  $('#content-status').value = 'published';
  $('#image-preview-box').hidden = true;
  $('#form-title').textContent = 'Tambah Berita / Pengumuman / Galeri';
  $('#cancel-edit').hidden = true;
}

async function deleteItem(id) {
  if (!window.confirm('Hapus konten ini secara permanen?')) return;
  const { error } = await supabase.from('cms_items').delete().eq('id', id);
  if (error) return message(formatSupabaseError(error, 'Konten gagal dihapus.'), true);
  message('Konten berhasil dihapus.');
  await loadItems();
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('#save-button');
  button.disabled = true;
  try {
    let imageUrl = existingImageUrl;
    const imageFile = $('#image-file').files[0];
    if (imageFile) {
      imageUrl = await uploadImageToStorage(imageFile);
    }
    const nextStatus = $('#content-status').value;
    const record = {
      kind: $('#kind').value,
      title: $('#title').value.trim(),
      excerpt: $('#excerpt').value.trim(),
      body: $('#body').value.trim(),
      image_url: imageUrl,
      status: nextStatus,
      published_at: nextStatus === 'published' ? editingPublishedAt || new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    };
    const query = editingId
      ? supabase.from('cms_items').update(record).eq('id', editingId)
      : supabase.from('cms_items').insert(record);
    const { error } = await query;
    if (error) throw error;
    message(
      record.status === 'published'
        ? 'Konten berhasil diterbitkan dan tampil di web utama!'
        : 'Draf berhasil disimpan.',
    );
    resetForm();
    await loadItems();
  } catch (error) {
    message(formatSupabaseError(error, 'Konten gagal disimpan.'), true);
  } finally {
    button.disabled = false;
  }
});
