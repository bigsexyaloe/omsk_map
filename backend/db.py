import json

import psycopg2
import psycopg2.extras

import config


def get_conn():
    return psycopg2.connect(
        host=config.PG_HOST,
        port=config.PG_PORT,
        user=config.PG_USER,
        password=config.PG_PASSWORD,
        dbname=config.PG_DB,
    )


def _parse_images(raw):
    if isinstance(raw, list):
        return raw
    return json.loads(raw or "[]")


def load_new_places():
    """Загрузить новые точки из БД."""
    conn = get_conn()
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(
                "SELECT id, title, description, latitude, longitude, images "
                "FROM places_new ORDER BY created_at DESC"
            )
            rows = cur.fetchall()
    finally:
        conn.close()

    return [
        {
            "id": row["id"],
            "title": row["title"],
            "description": row["description"],
            "coordinates": [row["latitude"], row["longitude"]],
            "images": _parse_images(row["images"]),
            "source": "new",
        }
        for row in rows
    ]


def insert_place(title, description, latitude, longitude, images):
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO places_new (title, description, latitude, longitude, images) "
                "VALUES (%s, %s, %s, %s, %s) RETURNING id",
                (title, description, latitude, longitude, json.dumps(images, ensure_ascii=False)),
            )
            new_id = cur.fetchone()[0]
        conn.commit()
        return new_id
    finally:
        conn.close()


def get_place_images(place_id):
    conn = get_conn()
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute("SELECT images FROM places_new WHERE id = %s", (place_id,))
            row = cur.fetchone()
        if not row:
            return None
        return _parse_images(row["images"])
    finally:
        conn.close()


def delete_place(place_id):
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM places_new WHERE id = %s", (place_id,))
        conn.commit()
    finally:
        conn.close()
