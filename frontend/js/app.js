// ============================================================
// Fallback-данные на случай недоступности backend
// ============================================================
const FALLBACK_PLACES = [
    {
        id: 1,
        title: 'Завод № 173 (Омский завод транспортного машиностроения)',
        description: 'Создан на базе эвакуированных заводов.',
        coordinates: [54.937277, 73.288909],
        images: [{ src: '21.jpg', description: '' }]
    },
    {
        id: 2,
        title: 'Омский шинный завод',
        description: 'Эвакуирован из Ленинграда.',
        coordinates: [54.929290, 73.383876],
        images: [{ src: '34.jpg', description: '' }]
    }
];

// ============================================================
// Состояние
// ============================================================
let map = null;
let initialBounds = null;
let placesData = [];
const markers = new Map();

let currentPlace = null;
let currentIndex = 0;
let activePlaceId = null;
let lightboxOpen = false;
let touchStartX = null;

const $ = (id) => document.getElementById(id);
const isMobile = () => window.matchMedia('(max-width: 960px)').matches;

// ============================================================
// Вспомогательные функции
// ============================================================

function computeBounds(coords, pad) {
    pad = pad || 0.05;
    let minLat = Infinity, maxLat = -Infinity;
    let minLng = Infinity, maxLng = -Infinity;
    coords.forEach(function (c) {
        if (c[0] < minLat) minLat = c[0];
        if (c[0] > maxLat) maxLat = c[0];
        if (c[1] < minLng) minLng = c[1];
        if (c[1] > maxLng) maxLng = c[1];
    });
    return L.latLngBounds(
        [minLat - pad, minLng - pad],
        [maxLat + pad, maxLng + pad]
    );
}

function getImageSrc(img) {
    // Старые точки (просто имя файла) → assets/images/
    // Новые точки (полный путь /uploads/...) → как есть
    if (!img || !img.src) return '';
    if (img.src.startsWith('/uploads/') || img.src.startsWith('http')) {
        return img.src;
    }
    return 'assets/images/' + img.src;
}

async function loadPlaces() {
    try {
        const response = await fetch('/api/places');
        if (!response.ok) throw new Error('API error');
        return await response.json();
    } catch (error) {
        console.warn('API недоступен, используем fallback-данные');
        return FALLBACK_PLACES;
    }
}

// ============================================================
// Список предприятий
// ============================================================

function renderPlacesList(places) {
    const list = $('places-list');
    list.innerHTML = '';
    places.forEach(function (place, index) {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.id = String(place.id);

        const num = document.createElement('span');
        num.className = 'list-num';
        num.textContent = String(index + 1);

        const title = document.createElement('span');
        title.className = 'list-title';
        title.textContent = place.title;

        btn.appendChild(num);
        btn.appendChild(title);
        btn.addEventListener('click', function () {
            selectPlace(place, { fromList: true });
        });
        li.appendChild(btn);
        list.appendChild(li);
    });
}

function setActiveListItem(id) {
    document.querySelectorAll('#places-list button').forEach(function (btn) {
        btn.classList.toggle('active', String(id) === btn.dataset.id);
    });
}

// ============================================================
// Маркеры
// ============================================================

function markerIcon(number, active) {
    return L.divIcon({
        className: 'custom-marker',
        html: '<div class="marker-pin' + (active ? ' active' : '') + '">' + number + '</div>',
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        tooltipAnchor: [0, -18]
    });
}

function setActiveMarker(id) {
    markers.forEach(function (entry, key) {
        const el = entry.marker.getElement();
        const pin = el && el.querySelector('.marker-pin');
        if (pin) {
            pin.classList.toggle('active', key === id);
        }
        entry.marker.setZIndexOffset(key === id ? 1000 : 0);
    });
}

// ============================================================
// Галерея
// ============================================================

function renderGallery(place, index) {
    const images = place.images || [];
    const galleryEl = $('gallery');
    if (images.length === 0) {
        galleryEl.classList.add('hidden');
        return;
    }
    galleryEl.classList.remove('hidden');

    const img = images[index];
    if (!img) return;

    const imgEl = $('gallery-image');
    imgEl.src = getImageSrc(img);
    imgEl.alt = img.description || place.title;
    imgEl.onerror = function () {
        this.onerror = null;
        this.src = '';
        this.alt = '(нет фото)';
    };

    $('gallery-counter').textContent = (index + 1) + ' из ' + images.length;
    $('gallery-description').textContent = img.description || '';

    const prevBtn = $('gallery-prev');
    const nextBtn = $('gallery-next');
    prevBtn.style.display = images.length > 1 ? '' : 'none';
    nextBtn.style.display = images.length > 1 ? '' : 'none';

    const thumbsEl = $('gallery-thumbs');
    thumbsEl.innerHTML = '';
    images.forEach(function (item, i) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'gallery-thumb-btn' + (i === index ? ' active' : '');
        btn.setAttribute('aria-label', 'Фото ' + (i + 1) + ' из ' + images.length + ': ' + (item.description || place.title));

        const thumb = document.createElement('img');
        thumb.src = getImageSrc(item);
        thumb.alt = '';
        thumb.className = 'gallery-thumb';
        thumb.loading = 'lazy';

        btn.appendChild(thumb);
        btn.addEventListener('click', function () {
            openGallery(place, i);
        });
        thumbsEl.appendChild(btn);
    });

    if (lightboxOpen) renderLightbox();
}

function openGallery(place, index) {
    currentPlace = place;
    currentIndex = index;
    renderGallery(place, index);
}

function prevImage() {
    if (!currentPlace || !currentPlace.images || currentPlace.images.length === 0) return;
    const total = currentPlace.images.length;
    currentIndex = (currentIndex - 1 + total) % total;
    renderGallery(currentPlace, currentIndex);
}

function nextImage() {
    if (!currentPlace || !currentPlace.images || currentPlace.images.length === 0) return;
    const total = currentPlace.images.length;
    currentIndex = (currentIndex + 1) % total;
    renderGallery(currentPlace, currentIndex);
}

// ============================================================
// Лайтбокс
// ============================================================

function renderLightbox() {
    if (!currentPlace || !currentPlace.images || currentPlace.images.length === 0) return;
    const images = currentPlace.images;
    const img = images[currentIndex];
    const imgEl = $('lightbox-image');
    imgEl.src = getImageSrc(img);
    imgEl.alt = img.description || currentPlace.title;

    const caption = $('lightbox-caption');
    const desc = img.description ? ' — ' + img.description : '';
    caption.textContent = currentPlace.title + ' · ' + (currentIndex + 1) + ' из ' + images.length + desc;

    const multiple = images.length > 1;
    $('lightbox-prev').style.display = multiple ? '' : 'none';
    $('lightbox-next').style.display = multiple ? '' : 'none';
}

function openLightbox() {
    if (!currentPlace || !currentPlace.images || currentPlace.images.length === 0) return;
    lightboxOpen = true;
    const lb = $('lightbox');
    lb.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    renderLightbox();
    $('lightbox-close').focus();
}

function closeLightbox() {
    lightboxOpen = false;
    $('lightbox').classList.add('hidden');
    document.body.style.overflow = '';
    $('gallery-open').focus();
}

// ============================================================
// Bottom sheet (mobile)
// ============================================================

function expandSheet() {
    if (!isMobile()) return;
    $('sidebar').classList.add('expanded');
    $('sheet-handle').setAttribute('aria-expanded', 'true');
}

function collapseSheet() {
    if (!isMobile()) return;
    $('sidebar').classList.remove('expanded');
    $('sheet-handle').setAttribute('aria-expanded', 'false');
}

function toggleSheet() {
    if ($('sidebar').classList.contains('expanded')) {
        collapseSheet();
    } else {
        expandSheet();
    }
}

// ============================================================
// Показ приветствия / завода
// ============================================================

function showWelcome() {
    currentPlace = null;
    currentIndex = 0;
    activePlaceId = null;
    $('sidebar-welcome').classList.remove('hidden');
    $('sidebar-place').classList.add('hidden');
    setActiveListItem(null);
    setActiveMarker(null);
    $('sidebar').scrollTop = 0;
    $('sidebar-content').scrollTop = 0;
    if (isMobile()) collapseSheet();
    if (map && initialBounds) {
        map.fitBounds(initialBounds, { padding: [30, 30], maxZoom: 12 });
    }
}

function focusPlaceOnMap(place, opts) {
    if (!map) return;
    opts = opts || {};
    const zoom = opts.zoom || Math.max(map.getZoom(), 13);
    map.setView([place.coordinates[0], place.coordinates[1]], zoom, { animate: false });
    if (isMobile()) {
        // На мобильном поднимаем метку в видимую полосу над bottom sheet
        const point = map.latLngToContainerPoint([place.coordinates[0], place.coordinates[1]]);
        map.panBy([point.x - 104, point.y - 96], { animate: false });
    }
}

function selectPlace(place, opts) {
    opts = opts || {};
    currentPlace = place;
    currentIndex = 0;
    activePlaceId = place.id;

    $('sidebar-welcome').classList.add('hidden');
    $('sidebar-place').classList.remove('hidden');

    const index = placesData.findIndex(function (p) { return p.id === place.id; });
    $('place-eyebrow').textContent = 'Предприятие ' + (index + 1) + ' из ' + placesData.length;
    $('place-title').textContent = place.title;
    $('place-description').textContent = place.description || '';

    setActiveListItem(place.id);
    setActiveMarker(place.id);
    renderGallery(place, 0);

    $('sidebar').scrollTop = 0;
    $('sidebar-content').scrollTop = 0;

    if (isMobile()) expandSheet();

    if (opts.fromList) {
        focusPlaceOnMap(place, { zoom: 13 });
    } else if (opts.fromMap && isMobile()) {
        focusPlaceOnMap(place, { zoom: map.getZoom() });
    }
}

// ============================================================
// Инициализация карты
// ============================================================

async function initMap() {
    placesData = await loadPlaces();
    renderPlacesList(placesData);

    if (placesData.length === 0) {
        $('map-container').innerHTML =
            '<div style="padding:40px;text-align:center;color:#726253;">Нет данных для отображения.</div>';
        return;
    }

    const coords = placesData.map(function (p) {
        return [p.coordinates[0], p.coordinates[1]];
    });

    const bounds = computeBounds(coords, 0.07);
    initialBounds = bounds;
    const panBounds = computeBounds(coords, 0.16);

    map = L.map('map-container', {
        center: bounds.getCenter(),
        zoom: 11,
        zoomControl: true,
        scrollWheelZoom: true,
        maxBounds: panBounds,
        maxBoundsViscosity: 1.0
    });

    map.setMinZoom(10);
    map.setMaxZoom(16);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
        maxZoom: 19
    }).addTo(map);

    map.fitBounds(bounds, { padding: [30, 30], maxZoom: 12 });

    placesData.forEach(function (place, index) {
        const number = index + 1;
        const marker = L.marker([place.coordinates[0], place.coordinates[1]], {
            icon: markerIcon(number, false),
            title: place.title,
            keyboard: true,
            riseOnHover: true
        }).addTo(map);

        marker.bindTooltip(place.title, {
            direction: 'top',
            offset: [0, -18],
            className: 'place-tooltip',
            opacity: 0.98
        });

        marker.on('click', function () {
            selectPlace(place, { fromMap: true });
        });

        markers.set(place.id, { marker: marker, number: number, place: place });
    });
}

// ============================================================
// Футер: на мобильном переносим внутрь bottom sheet
// ============================================================

function syncFooterPlacement(mediaQuery) {
    const footer = $('site-footer');
    const content = $('sidebar-content');
    if (mediaQuery.matches) {
        if (footer.parentElement !== content) content.appendChild(footer);
    } else if (footer.parentElement !== document.body) {
        document.body.appendChild(footer);
    }
}

// ============================================================
// Обработчики
// ============================================================

document.addEventListener('DOMContentLoaded', function () {
    const mediaQuery = window.matchMedia('(max-width: 960px)');
    syncFooterPlacement(mediaQuery);
    if (mediaQuery.addEventListener) mediaQuery.addEventListener('change', function () {
        syncFooterPlacement(mediaQuery);
    });

    $('gallery-prev').addEventListener('click', prevImage);
    $('gallery-next').addEventListener('click', nextImage);
    $('gallery-open').addEventListener('click', openLightbox);
    $('back-to-list').addEventListener('click', showWelcome);
    $('sheet-handle').addEventListener('click', toggleSheet);

    $('lightbox-close').addEventListener('click', closeLightbox);
    $('lightbox-prev').addEventListener('click', prevImage);
    $('lightbox-next').addEventListener('click', nextImage);
    $('lightbox').addEventListener('click', function (e) {
        if (e.target === $('lightbox')) closeLightbox();
    });

    $('lightbox').addEventListener('touchstart', function (e) {
        if (e.touches.length === 1) touchStartX = e.touches[0].clientX;
    }, { passive: true });

    $('lightbox').addEventListener('touchend', function (e) {
        if (touchStartX === null) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        touchStartX = null;
        if (Math.abs(dx) > 50) {
            if (dx > 0) prevImage(); else nextImage();
        }
    }, { passive: true });

    document.addEventListener('keydown', function (e) {
        if (lightboxOpen) {
            if (e.key === 'Escape') { closeLightbox(); return; }
            if (e.key === 'ArrowLeft') { prevImage(); return; }
            if (e.key === 'ArrowRight') { nextImage(); return; }
        } else if (currentPlace) {
            if (e.key === 'ArrowLeft') prevImage();
            if (e.key === 'ArrowRight') nextImage();
        }
    });

    initMap();
});
