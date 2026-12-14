let authPassword = '';

async function loadPlaces() {
    authPassword = document.getElementById('auth-password').value;
    const status = document.getElementById('status');
    status.className = 'status'; status.style.display = 'none';

    const auth = btoa('admin:' + authPassword);
    try {
        const response = await fetch('/api/places/new', { headers: { 'Authorization': 'Basic ' + auth } });
        if (!response.ok) { status.className = 'status error'; status.style.display = 'block'; status.textContent = 'Неверный пароль или ошибка сервера'; return; }
        const places = await response.json();
        renderList(places);
    } catch (err) {
        status.className = 'status error'; status.style.display = 'block';
        status.textContent = 'Ошибка сети: ' + err.message;
    }
}

function renderList(places) {
    const container = document.getElementById('places-list');
    if (!places || places.length === 0) {
        container.innerHTML = '<div class="empty">Нет точек, добавленных через /add</div>';
        return;
    }
    container.innerHTML = places.map(p => `
        <div class="place-card" id="place-${p.id}">
            <div>
                <h3>${escapeHtml(p.title)}</h3>
                <div class="meta">ID: ${p.id} | ${p.coordinates[0].toFixed(6)}, ${p.coordinates[1].toFixed(6)} | Фото: ${p.images ? p.images.length : 0}</div>
            </div>
            <button class="delete-btn" onclick="deletePlace(${p.id})">Удалить</button>
        </div>
    `).join('');
}

async function deletePlace(id) {
    if (!confirm('Удалить точку #' + id + '?')) return;
    const btn = document.querySelector('#place-' + id + ' .delete-btn');
    btn.disabled = true; btn.textContent = '...';

    const auth = btoa('admin:' + authPassword);
    const status = document.getElementById('status');
    try {
        const response = await fetch('/api/places/' + id, { method: 'DELETE', headers: { 'Authorization': 'Basic ' + auth } });
        if (response.ok) {
            document.getElementById('place-' + id).remove();
            status.className = 'status success'; status.style.display = 'block';
            status.textContent = 'Точка #' + id + ' удалена';
            setTimeout(() => { status.style.display = 'none'; }, 3000);
        } else {
            const err = await response.json();
            status.className = 'status error'; status.style.display = 'block';
            status.textContent = 'Ошибка: ' + (err.detail || '');
        }
    } catch (err) {
        status.className = 'status error'; status.style.display = 'block';
        status.textContent = 'Ошибка: ' + err.message;
    }
    btn.disabled = false; btn.textContent = 'Удалить';
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}
