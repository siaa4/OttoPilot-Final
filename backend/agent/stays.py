"""Real places to stay from Google Hotels (via SerpAPI): hotels, or vacation rentals (Airbnb, Vrbo, …) for "BnB".

Each listing has a real name, the total price for the trip's dates, photos, rating and a link to the listing.
Without SERPAPI_KEY this returns [] and Otto falls back to suggesting well-known places itself.
"""
import os

import requests


def search(city, country, check_in, check_out, kind="hotel", max_total=None, adults=1):
    key = os.environ.get("SERPAPI_KEY", "").strip()
    if not key:
        return []
    params = {
        "engine": "google_hotels", "q": f"{city}, {country}" if country else city,
        "check_in_date": str(check_in)[:10], "check_out_date": str(check_out)[:10],
        "adults": adults, "currency": "USD", "gl": "us", "hl": "en", "api_key": key,
    }
    if kind == "bnb":
        params["vacation_rentals"] = "true"
    try:
        r = requests.get("https://serpapi.com/search.json", params=params, timeout=25)
        r.raise_for_status()
        props = r.json().get("properties") or []
    except Exception as e:
        print(f"[stays] live search failed for {city}: {e}")
        return []
    out = []
    for p in props:
        total = (p.get("total_rate") or {}).get("extracted_lowest")
        nightly = (p.get("rate_per_night") or {}).get("extracted_lowest")
        if not total or not p.get("name"):
            continue
        if max_total and total > max_total:
            continue
        gps = p.get("gps_coordinates") or {}
        out.append({
            "option_id": f"S{len(out) + 1}",
            "name": p["name"][:80],
            "kind": "bnb" if kind == "bnb" else "hotel",
            "type": p.get("type") or ("vacation rental" if kind == "bnb" else "hotel"),
            "price": float(total), "nightly": float(nightly) if nightly else None,
            "rating": p.get("overall_rating"), "reviews": p.get("reviews"),
            "photos": [i.get("original_image") or i.get("thumbnail") for i in (p.get("images") or [])[:6]
                       if i.get("original_image") or i.get("thumbnail")],
            "link": p.get("link") or p.get("serpapi_property_details_link", "").split("&api_key")[0],
            "area": (p.get("nearby_places") or [{}])[0].get("name", "")[:40] if p.get("nearby_places") else "",
            "description": ", ".join((p.get("amenities") or [])[:4]) or p.get("description", "")[:120],
            "amenities": (p.get("amenities") or [])[:14],
            "lat": gps.get("latitude"), "lng": gps.get("longitude"),
        })
        if len(out) >= 12:
            break
    return sorted(out, key=lambda s: s["price"])
