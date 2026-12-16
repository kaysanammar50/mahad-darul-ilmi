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

const escapeHtml = (value = '') =>
  String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));

const getByPath = (obj, path) =>
  path.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), obj);

const PILLAR_ICONS = [
  '<path stroke-linecap="round" stroke-linejoin="round" d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />',
  '<path stroke-linecap="round" stroke-linejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />',
  '<path stroke-linecap="round" stroke-linejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />',
  '<path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />',
  '<path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />',
  '<path stroke-linecap="round" stroke-linejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />',
];

const FACILITY_ICONS = [
  '<path stroke-linecap="round" stroke-linejoin="round" d="M8 14v3m4-3v3m4-3v3M3 21h18M3 10h18M3 7l9-4 9 4M4 10h16v11H4V10z" />',
  '<path stroke-linecap="round" stroke-linejoin="round" d="M12 14l9-5-9-5-9 5 9 5z" /><path stroke-linecap="round" stroke-linejoin="round" d="M12 14l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14z" />',
  '<path stroke-linecap="round" stroke-linejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />',
  '<path stroke-linecap="round" stroke-linejoin="round" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" /><path stroke-linecap="round" stroke-linejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />',
  '<path stroke-linecap="round" stroke-linejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />',
];

function applySiteSettings(settings) {
  document.querySelectorAll('[data-cms]').forEach((el) => {
    const val = getByPath(settings, el.dataset.cms);
    if (typeof val === 'string') {
      el.textContent = val;
    }
  });

  document.querySelectorAll('[data-cms-href]').forEach((el) => {
    const val = getByPath(settings, el.dataset.cmsHref);
    if (typeof val === 'string' && val.trim()) {
      el.setAttribute('href', val);
    }
  });

  // Hero stats
  const statsEl = document.getElementById('hero-stats');
  if (statsEl && Array.isArray(settings.hero?.stats)) {
    const colors = ['text-amber-300', 'text-emerald-200', 'text-white'];
    statsEl.innerHTML = settings.hero.stats
      .map(
        (st, idx) => `
        <div>
          <p class="font-extrabold ${colors[idx % colors.length]}">${escapeHtml(st.label)}</p>
          <p class="text-slate-300">${escapeHtml(st.sub)}</p>
        </div>`,
      )
      .join('');
  }

  // Hero program summary
  const summaryEl = document.getElementById('hero-program-summary');
  if (summaryEl && Array.isArray(settings.hero?.program_summary)) {
    const badgeColors = [
      'bg-emerald-500/25 text-emerald-200 ring-emerald-300/20',
      'bg-amber-500/25 text-amber-200 ring-amber-300/20',
      'bg-white/15 text-white ring-white/20',
    ];
    summaryEl.innerHTML = settings.hero.program_summary
      .map(
        (row, idx) => `
        <div class="flex items-start gap-3 rounded-xl bg-white/5 p-3">
          <span class="shrink-0 rounded-lg px-2.5 py-1 text-xs font-extrabold ring-1 ${badgeColors[idx % badgeColors.length]}">${escapeHtml(row.code)}</span>
          <div>
            <p class="font-bold text-white">${escapeHtml(row.title)}</p>
            <p class="mt-0.5 text-xs text-slate-300">${escapeHtml(row.desc)}</p>
          </div>
        </div>`,
      )
      .join('');
  }

  // Profil paragraphs
  const paragraphsEl = document.getElementById('profil-paragraphs');
  if (paragraphsEl && Array.isArray(settings.profil?.paragraphs)) {
    const valid = settings.profil.paragraphs.filter((p) => String(p).trim());
    if (valid.length) {
      paragraphsEl.innerHTML = valid.map((p) => `<p>${escapeHtml(p)}</p>`).join('');
    }
  }

  // Misi grid
  const misiGrid = document.getElementById('misi-grid');
  if (misiGrid && Array.isArray(settings.visi_misi?.misi)) {
    const valid = settings.visi_misi.misi.filter((m) => String(m).trim());
    if (valid.length) {
      misiGrid.innerHTML = valid
        .map(
          (item, idx) => `
          <div class="rounded-2xl border border-slate-200/90 bg-pondok-cream p-5 transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md">
            <span class="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-pondok-primary text-xs font-extrabold text-white">${String(idx + 1).padStart(2, '0')}</span>
            <p class="mt-3 text-sm font-semibold leading-relaxed text-slate-800">${escapeHtml(item)}</p>
          </div>`,
        )
        .join('');
    }
  }

  // 6 Pillars
  const pillarsGrid = document.getElementById('pillars-grid');
  if (pillarsGrid && Array.isArray(settings.visi_misi?.pillars)) {
    pillarsGrid.innerHTML = settings.visi_misi.pillars
      .map((item, idx) => {
        const isAmber = idx === 2 || idx === 5;
        const iconStyle = isAmber
          ? 'bg-amber-50 text-pondok-gold ring-amber-200/70'
          : 'bg-emerald-50 text-pondok-primary ring-emerald-200/70';
        return `
          <article class="group rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md">
            <div class="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl ring-1 ${iconStyle}">
              <svg class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                ${PILLAR_ICONS[idx % PILLAR_ICONS.length]}
              </svg>
            </div>
            <h4 class="font-bold text-slate-900">${escapeHtml(item.title)}</h4>
            <p class="mt-1.5 text-sm leading-relaxed text-slate-600">${escapeHtml(item.desc)}</p>
          </article>`;
      })
      .join('');
  }

  // Program: Jenjang cards & Kurikulum cards
  const jenjangGrid = document.getElementById('jenjang-grid');
  if (jenjangGrid && Array.isArray(settings.program?.jenjang_cards)) {
    const accents = [
      { bar: 'bg-emerald-600', pill: 'bg-emerald-700', tag: 'text-emerald-700' },
      { bar: 'bg-pondok-primary', pill: 'bg-pondok-primary', tag: 'text-pondok-primary' },
      { bar: 'bg-pondok-gold', pill: 'bg-pondok-gold', tag: 'text-amber-700' },
    ];
    jenjangGrid.innerHTML = settings.program.jenjang_cards
      .map((card, idx) => {
        const a = accents[idx % accents.length];
        return `
          <article class="flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
            <div class="h-2 ${a.bar}"></div>
            <div class="flex flex-1 flex-col p-7">
              <div class="mb-4 flex items-center justify-between gap-2">
                <span class="rounded-lg ${a.pill} px-3 py-1 text-xs font-bold text-white">${escapeHtml(card.badge)}</span>
                <span class="text-xs font-semibold ${a.tag}">${escapeHtml(card.tag)}</span>
              </div>
              <h3 class="text-xl font-bold text-slate-900">${escapeHtml(card.title)}</h3>
              <p class="mt-2 text-sm leading-relaxed text-slate-600">${escapeHtml(card.desc)}</p>
              ${
                card.note
                  ? `<p class="mt-auto pt-5"><span class="block rounded-xl bg-emerald-50/80 p-3.5 text-xs font-medium text-emerald-950 sm:text-sm">${escapeHtml(card.note)}</span></p>`
                  : ''
              }
            </div>
          </article>`;
      })
      .join('');
  }

  const kurikulumGrid = document.getElementById('kurikulum-grid');
  if (kurikulumGrid && Array.isArray(settings.program?.kurikulum_cards)) {
    kurikulumGrid.innerHTML = settings.program.kurikulum_cards
      .map((card, idx) => {
        const isFirst = idx === 0;
        const wrap = isFirst
          ? 'bg-gradient-to-br from-pondok-dark to-emerald-900 text-white shadow-md'
          : 'border border-slate-200 bg-white shadow-sm';
        const tagClass = isFirst ? 'text-amber-300' : 'text-pondok-primary';
        const titleClass = isFirst ? 'text-white' : 'text-slate-900';
        const listClass = isFirst ? 'border-t border-white/15 pt-3 text-slate-200' : 'pt-2 text-slate-600';
        return `
          <article class="space-y-3 rounded-2xl p-6 ${wrap}">
            <div class="text-xs font-bold uppercase tracking-wider ${tagClass}">${escapeHtml(card.tag)}</div>
            <h3 class="text-lg font-bold ${titleClass}">${escapeHtml(card.title)}</h3>
            <ul class="space-y-1.5 text-xs sm:text-sm ${listClass}">
              ${(card.items || []).map((li) => `<li>• ${escapeHtml(li)}</li>`).join('')}
            </ul>
          </article>`;
      })
      .join('');
  }

  // Jadwal Putra & Putri
  renderSchedule('schedule-putra-list', settings.jadwal?.putra);
  renderSchedule('schedule-putri-list', settings.jadwal?.putri);

  // Fasilitas cards & photos
  const facCardsEl = document.getElementById('fasilitas-cards');
  if (facCardsEl && Array.isArray(settings.fasilitas?.cards)) {
    facCardsEl.innerHTML = settings.fasilitas.cards
      .map((card, idx) => {
        const iconStyle = idx === 3 ? 'bg-amber-50 text-pondok-gold' : 'bg-emerald-50 text-pondok-primary';
        return `
          <article class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <div class="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl ${iconStyle}">
              <svg class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                ${FACILITY_ICONS[idx % FACILITY_ICONS.length]}
              </svg>
            </div>
            <h3 class="font-bold text-slate-900">${escapeHtml(card.title)}</h3>
            <p class="mt-1 text-xs leading-relaxed text-slate-600">${escapeHtml(card.desc)}</p>
          </article>`;
      })
      .join('');
  }

  const facPhotosEl = document.getElementById('fasilitas-photos');
  if (facPhotosEl && Array.isArray(settings.fasilitas?.photos)) {
    facPhotosEl.innerHTML = settings.fasilitas.photos
      .map(
        (photo) => `
        <figure class="group relative cursor-pointer overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg" data-fac-src="${escapeHtml(photo.url)}" data-fac-title="${escapeHtml(photo.title)}">
          <div class="overflow-hidden">
            <img src="${escapeHtml(photo.url)}" alt="${escapeHtml(photo.alt || photo.title)}" class="aspect-[4/3] w-full object-cover transition duration-300 group-hover:scale-105" loading="lazy" />
          </div>
          <figcaption class="flex items-center justify-between p-4 text-sm font-bold text-slate-800">
            <span>${escapeHtml(photo.title)}</span>
            <span class="text-xs font-medium text-pondok-primary opacity-80 group-hover:opacity-100">Perbesar ↗</span>
          </figcaption>
        </figure>`,
      )
      .join('');

    facPhotosEl.querySelectorAll('[data-fac-src]').forEach((el) => {
      el.addEventListener('click', () => {
        if (window.openLightbox) window.openLightbox(el.dataset.facSrc, el.dataset.facTitle);
      });
    });

    // Sync hero preview photos with first 3 facility photos
    const heroPreview = document.getElementById('hero-photos-preview');
    if (heroPreview && settings.fasilitas.photos.length >= 3) {
      heroPreview.innerHTML = settings.fasilitas.photos
        .slice(0, 3)
        .map(
          (p) => `
          <button type="button" data-hero-photo-src="${escapeHtml(p.url)}" data-hero-photo-title="${escapeHtml(p.title)}" class="group relative overflow-hidden rounded-xl ring-1 ring-white/25">
            <img src="${escapeHtml(p.url)}" alt="${escapeHtml(p.title)}" class="h-20 w-full object-cover transition duration-300 group-hover:scale-105" />
          </button>`,
        )
        .join('');
      heroPreview.querySelectorAll('[data-hero-photo-src]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (window.openLightbox) window.openLightbox(btn.dataset.heroPhotoSrc, btn.dataset.heroPhotoTitle);
        });
      });
    }
  }

  // WhatsApp PSB & floating WA link
  const waNum = String(settings.psb?.whatsapp_number || '').replace(/\D/g, '');
  if (waNum) {
    const waHref = `https://wa.me/${waNum}?text=Assalamu'alaikum%20Admin%20Ma'had%20Darul%20Ilmi,%20saya%20ingin%20bertanya%20informasi%20PSB.`;
    const waLink = document.getElementById('psb-wa-link');
    const floatWa = document.getElementById('floating-wa-link');
    if (waLink) waLink.href = waHref;
    if (floatWa) floatWa.href = waHref;
  }

  // PSB posters
  if (window.psbPosters && settings.psb?.posters) {
    for (const key of ['mti', 'mtw-putra', 'mtw-putri', 'mta-putra']) {
      if (settings.psb.posters[key]) {
        window.psbPosters[key].src = settings.psb.posters[key];
      }
    }
    const activeTab = document.querySelector('[data-psb-poster][aria-selected="true"]');
    if (activeTab && window.selectPsbPoster) {
      window.selectPsbPoster(activeTab.dataset.psbPoster);
    }
  }
}

function renderSchedule(containerId, rows) {
  const container = document.getElementById(containerId);
  if (!container || !Array.isArray(rows) || !rows.length) return;
  container.innerHTML = rows
    .map((row) => {
      const isAmber = row.highlight === 'amber';
      const isEmerald = row.highlight === true || row.highlight === 'emerald';
      const rowBg = isAmber ? 'bg-amber-50/80' : isEmerald ? 'bg-emerald-50/70' : '';
      const dotColor = isAmber ? 'bg-amber-500' : isEmerald ? 'bg-pondok-primary' : 'bg-slate-300';
      const timeColor = isAmber ? 'text-amber-800' : 'text-pondok-primary';
      const textWeight = isAmber || isEmerald ? 'font-semibold text-slate-900' : 'text-slate-700';
      return `
        <div class="flex flex-col gap-1 ${rowBg} px-6 py-3.5 sm:flex-row sm:items-center sm:gap-5">
          <div class="flex items-center gap-3 sm:w-40 sm:shrink-0">
            <span class="h-2 w-2 shrink-0 rounded-full ${dotColor}"></span>
            <span class="font-bold ${timeColor}">${escapeHtml(row.time)}</span>
          </div>
          <span class="${textWeight}">${escapeHtml(row.activity)}</span>
        </div>`;
    })
    .join('');
}

const dateLabel = (value) =>
  value ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(new Date(value)) : '';

function openNewsModal(item) {
  const modal = document.getElementById('news-modal');
  if (!modal) return;
  const img = document.getElementById('news-modal-image');
  const meta = document.getElementById('news-modal-meta');
  const title = document.getElementById('news-modal-title');
  const excerpt = document.getElementById('news-modal-excerpt');
  const body = document.getElementById('news-modal-body');

  if (item.image_url) {
    img.src = item.image_url;
    img.alt = item.title;
    img.classList.remove('hidden');
  } else {
    img.classList.add('hidden');
  }
  meta.textContent = `${item.kind}${item.published_at ? ` · ${dateLabel(item.published_at)}` : ''}`;
  title.textContent = item.title;
  excerpt.textContent = item.excerpt || '';
  excerpt.hidden = !item.excerpt;
  body.textContent = item.body || item.excerpt || '';
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

// Render default structure immediately so sections are populated even before network response
applySiteSettings(DEFAULT_SITE_SETTINGS);

if (SUPABASE_URL && SUPABASE_ANON_KEY) {
  const createClient = await loadCreateClient();
  if (!createClient) {
    console.warn('Gagal memuat library Supabase JS dari CDN.');
  } else {
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  const settingsPromise = supabase.from('site_settings').select('key,data');
  const itemsPromise = supabase
    .from('cms_items')
    .select('id,kind,title,excerpt,body,image_url,published_at')
    .eq('status', 'published')
    .order('published_at', { ascending: false });

  const [settingsRes, itemsRes] = await Promise.all([settingsPromise, itemsPromise]);

  if (settingsRes.error) {
    console.warn('Gagal memuat site_settings dari Supabase:', settingsRes.error.message);
  } else if (Array.isArray(settingsRes.data) && settingsRes.data.length) {
    applySiteSettings(mergeSiteSettings(settingsRes.data));
  }

  if (itemsRes.error) {
    console.warn('Gagal memuat cms_items dari Supabase:', itemsRes.error.message);
  } else if (Array.isArray(itemsRes.data)) {
    const news = itemsRes.data.filter((item) => item.kind === 'berita' || item.kind === 'pengumuman');
    const gallery = itemsRes.data.filter((item) => item.kind === 'galeri');
    const newsSection = document.getElementById('kabar');
    const gallerySection = document.getElementById('galeri-dinamis');

    if (news.length || gallery.length) {
      document.getElementById('nav-kabar')?.classList.remove('hidden');
      document.getElementById('mobile-nav-kabar')?.classList.remove('hidden');
      if (!news.length && gallery.length) {
        document.getElementById('nav-kabar')?.setAttribute('href', '#galeri-dinamis');
        document.getElementById('mobile-nav-kabar')?.setAttribute('href', '#galeri-dinamis');
      }
    }

    if (news.length && newsSection) {
      newsSection.hidden = false;
      const newsListEl = document.getElementById('kabar-list');
      const filterButtons = document.querySelectorAll('[data-kabar-filter]');
      let activeFilter = 'all';

      const renderNews = () => {
        const filtered = activeFilter === 'all' ? news : news.filter((item) => item.kind === activeFilter);
        newsListEl.innerHTML = filtered.length
          ? filtered
              .map(
                (item) => `
              <article class="group flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-pondok-cream shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
                ${
                  item.image_url
                    ? `<div class="overflow-hidden"><img src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.title)}" class="aspect-[16/10] w-full object-cover transition duration-300 group-hover:scale-105" loading="lazy"></div>`
                    : ''
                }
                <div class="flex flex-1 flex-col p-6">
                  <div class="flex items-center gap-2">
                    <span class="rounded-full ${item.kind === 'pengumuman' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'} px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide">${escapeHtml(item.kind)}</span>
                    ${item.published_at ? `<span class="text-xs text-slate-500">${escapeHtml(dateLabel(item.published_at))}</span>` : ''}
                  </div>
                  <h3 class="mt-3 text-lg font-bold leading-snug text-slate-900">${escapeHtml(item.title)}</h3>
                  ${item.excerpt ? `<p class="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600">${escapeHtml(item.excerpt)}</p>` : ''}
                  ${
                    item.body || item.excerpt
                      ? `<button type="button" data-read-news="${escapeHtml(item.id)}" class="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-bold text-pondok-primary hover:text-pondok-dark">
                          <span>Baca selengkapnya</span>
                          <span>→</span>
                        </button>`
                      : ''
                  }
                </div>
              </article>`,
              )
              .join('')
          : '<p class="col-span-full rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">Belum ada item untuk kategori ini.</p>';

        newsListEl.querySelectorAll('[data-read-news]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const found = news.find((n) => n.id === btn.dataset.readNews);
            if (found) openNewsModal(found);
          });
        });
      };

      filterButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
          activeFilter = btn.dataset.kabarFilter;
          filterButtons.forEach((b) => {
            const isActive = b === btn;
            b.className = isActive
              ? 'rounded-lg bg-pondok-primary px-3.5 py-2 text-white shadow-sm transition'
              : 'rounded-lg px-3.5 py-2 text-slate-600 transition hover:text-slate-900';
          });
          renderNews();
        });
      });

      renderNews();
    }

    if (gallery.length && gallerySection) {
      gallerySection.hidden = false;
      const galleryListEl = document.getElementById('galeri-dinamis-list');
      galleryListEl.innerHTML = gallery
        .map(
          (item) => `
          <figure class="group cursor-pointer overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg" data-gallery-id="${escapeHtml(item.id)}">
            ${
              item.image_url
                ? `<div class="overflow-hidden"><img src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.title)}" class="aspect-[4/3] w-full object-cover transition duration-300 group-hover:scale-105" loading="lazy"></div>`
                : ''
            }
            <figcaption class="p-5">
              <div class="flex items-center justify-between gap-2">
                <p class="font-bold text-slate-900">${escapeHtml(item.title)}</p>
                ${item.image_url ? '<span class="shrink-0 text-xs font-semibold text-pondok-primary">Perbesar ↗</span>' : ''}
              </div>
              ${item.excerpt ? `<p class="mt-1.5 text-sm text-slate-600">${escapeHtml(item.excerpt)}</p>` : ''}
            </figcaption>
          </figure>`,
        )
        .join('');

      galleryListEl.querySelectorAll('[data-gallery-id]').forEach((card) => {
        card.addEventListener('click', () => {
          const found = gallery.find((g) => g.id === card.dataset.galleryId);
          if (found?.image_url && window.openLightbox) {
            window.openLightbox(found.image_url, found.title, found.excerpt || found.body || '');
          }
        });
      });
    }
  }
}
}
