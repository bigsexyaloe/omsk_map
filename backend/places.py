import json
from pathlib import Path


def load_places_json():
    """Загрузить старые точки из places.json (7 заводов)."""
    path = Path(__file__).resolve().parent / "data" / "places.json"
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)
