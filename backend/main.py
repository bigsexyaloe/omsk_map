from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

import auth
import config
import db
import places
import uploads

app = FastAPI(
    title="Omsk Map API",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(config.UPLOAD_DIR)), name="uploads")


@app.get("/api/places")
def get_places():
    """Старые точки (из JSON) + новые (из БД)."""
    return places.load_places_json() + db.load_new_places()


@app.get("/api/places/new")
def get_new_places(_=Depends(auth.verify_password)):
    """Список новых точек из БД (требуется пароль)."""
    return db.load_new_places()


@app.get("/api/places/{place_id}")
def get_place(place_id: int):
    for place in db.load_new_places():
        if place["id"] == place_id:
            return place
    for place in places.load_places_json():
        if place["id"] == place_id:
            return place
    raise HTTPException(404, "Place not found")


@app.post("/api/places")
def add_place(
    title: str = Form(...),
    description: str = Form(""),
    latitude: float = Form(...),
    longitude: float = Form(...),
    files: list[UploadFile] = File([]),
    _=Depends(auth.verify_password),
):
    """Добавить новую точку (HTTP Basic Auth, пароль из ADD_PASSWORD)."""
    image_urls = []
    try:
        for file in files:
            if file.filename:
                image_urls.append(uploads.save_upload(file))
        new_id = db.insert_place(title, description, latitude, longitude, image_urls)
    except Exception:
        for image in image_urls:
            uploads.remove_upload(image["src"])
        raise
    return {"id": new_id, "title": title, "images": image_urls, "status": "created"}


@app.delete("/api/places/{place_id}")
def delete_place(place_id: int, _=Depends(auth.verify_password)):
    """Удалить точку из БД + файлы фото (требуется пароль)."""
    images = db.get_place_images(place_id)
    if images is None:
        raise HTTPException(404, "Place not found or not deletable")
    db.delete_place(place_id)
    for image in images:
        uploads.remove_upload(image.get("src", ""))
    return {"id": place_id, "status": "deleted", "files_removed": len(images)}


@app.get("/health")
def health():
    return {"status": "ok"}
