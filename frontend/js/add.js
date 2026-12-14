// --- Мини-карта для выбора координат ---
const defaultLat = 54.9800, defaultLng = 73.3700, defaultZoom = 11;
let marker = null;

const map = L.map('mini-map', {
    scrollWheelZoom: false,
    attributionControl: false
}).setView([defaultLat, defaultLng], defaultZoom);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: ''
}).addTo(map);

function setCoords(lat, lng) {
    document.getElementById('latitude').value = lat.toFixed(6);
    document.getElementById('longitude').value = lng.toFixed(6);
    if (!marker) {
        marker = L.marker([lat, lng], { draggable: true }).addTo(map);
        marker.on('dragend', function() {
            const pos = marker.getLatLng();
            setCoords(pos.lat, pos.lng);
        });
    } else {
        marker.setLatLng([lat, lng]);
    }
}

map.on('click', function(e) { setCoords(e.latlng.lat, e.latlng.lng); });

// --- Отправка формы ---
document.getElementById('add-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('submit-btn');
    const status = document.getElementById('status');
    const password = document.getElementById('password').value;
    const lat = document.getElementById('latitude').value;
    const lng = document.getElementById('longitude').value;

    if (!lat || !lng) { status.className = 'status error'; status.style.display = 'block'; status.textContent = 'Выберите точку на карте'; return; }

    btn.disabled = true; btn.textContent = 'Отправка...';
    status.className = 'status'; status.style.display = 'none';

    const formData = new FormData();
    formData.append('title', document.getElementById('title').value);
    formData.append('description', document.getElementById('description').value);
    formData.append('latitude', lat);
    formData.append('longitude', lng);
    for (const file of document.getElementById('files').files) formData.append('files', file);

    const auth = btoa('admin:' + password);
    try {
        const response = await fetch('/api/places', { method: 'POST', headers: { 'Authorization': 'Basic ' + auth }, body: formData });
        if (response.ok) {
            const data = await response.json();
            status.className = 'status success'; status.style.display = 'block';
            status.textContent = 'Точка добавлена! ID: ' + data.id + '. Перенаправление...';
            setTimeout(() => { window.location.href = '/'; }, 2000);
        } else {
            const err = await response.json();
            status.className = 'status error'; status.style.display = 'block';
            status.textContent = response.status === 401 ? 'Неверный пароль' : 'Ошибка: ' + (err.detail || '');
        }
    } catch (err) {
        status.className = 'status error'; status.style.display = 'block';
        status.textContent = 'Ошибка сети: ' + err.message;
    } finally {
        btn.disabled = false; btn.textContent = 'Добавить точку';
    }
});
