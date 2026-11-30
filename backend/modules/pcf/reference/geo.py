"""Approximate country centroids (lat, lon) and land regions, for the 'Auto' inbound transport estimate.

The estimate is deliberately simple and is labelled 'estimated' in the UI and reports:
- same country: road, DOMESTIC_KM
- same land region and great-circle < 3,000 km: road, great-circle x 1.2
- otherwise: sea, great-circle x 1.35, plus a road leg of PORT_KM at each end.
"""
import math

DOMESTIC_KM = 300
PORT_KM = 300

# name: (lat, lon, land region)
COUNTRIES: dict[str, tuple[float, float, str]] = {
    "India": (22.0, 79.0, "south-asia"), "Bangladesh": (23.7, 90.3, "south-asia"), "Sri Lanka": (7.8, 80.7, "south-asia"),
    "Pakistan": (30.0, 70.0, "south-asia"), "Nepal": (28.2, 84.1, "south-asia"),
    "China": (33.0, 110.0, "east-asia"), "Japan": (36.2, 138.3, "japan"), "South Korea": (36.5, 127.9, "korea"),
    "Taiwan": (23.7, 121.0, "taiwan"), "Viet Nam": (16.0, 107.8, "east-asia"), "Thailand": (15.1, 101.0, "east-asia"),
    "Malaysia": (3.8, 102.0, "east-asia"), "Indonesia": (-2.5, 118.0, "indonesia"), "Singapore": (1.35, 103.8, "east-asia"),
    "Philippines": (12.9, 122.0, "philippines"),
    "Germany": (51.2, 10.4, "europe"), "France": (46.6, 2.4, "europe"), "Italy": (42.8, 12.6, "europe"),
    "Spain": (40.2, -3.7, "europe"), "Poland": (52.1, 19.4, "europe"), "Netherlands": (52.2, 5.5, "europe"),
    "Belgium": (50.6, 4.6, "europe"), "Austria": (47.6, 14.1, "europe"), "Czechia": (49.8, 15.5, "europe"),
    "Sweden": (62.0, 15.0, "europe"), "Finland": (64.0, 26.0, "europe"), "Denmark": (56.0, 10.0, "europe"),
    "Portugal": (39.6, -8.0, "europe"), "Romania": (45.9, 25.0, "europe"), "Hungary": (47.2, 19.4, "europe"),
    "Türkiye": (39.0, 35.2, "europe"), "Ukraine": (49.0, 31.4, "europe"), "Switzerland": (46.8, 8.2, "europe"),
    "United Kingdom": (54.0, -2.5, "uk"), "Ireland": (53.2, -8.2, "uk"), "Norway": (61.0, 9.0, "europe"),
    "United States": (39.8, -98.6, "north-america"), "Canada": (56.1, -106.3, "north-america"), "Mexico": (23.6, -102.6, "north-america"),
    "Brazil": (-10.8, -52.9, "south-america"), "Argentina": (-34.0, -64.0, "south-america"), "Chile": (-35.7, -71.5, "south-america"),
    "South Africa": (-29.0, 25.1, "africa-south"), "Egypt": (26.8, 30.8, "mena"), "Morocco": (31.8, -7.1, "mena"),
    "Saudi Arabia": (23.9, 45.1, "mena"), "United Arab Emirates": (23.4, 53.8, "mena"),
    "Australia": (-25.3, 133.8, "australia"),
}

ALIASES = {"USA": "United States", "US": "United States", "UK": "United Kingdom", "Vietnam": "Viet Nam", "Turkey": "Türkiye",
           "UAE": "United Arab Emirates", "Korea": "South Korea", "Republic of Korea": "South Korea"}


def norm_country(loc: str | None) -> str | None:
    """'Gurugram, Haryana, India' -> 'India'. Returns None when unknown."""
    if not loc:
        return None
    last = loc.split(",")[-1].strip()
    last = ALIASES.get(last, last)
    if last in COUNTRIES:
        return last
    for c in COUNTRIES:
        if c.lower() == last.lower():
            return c
    return None


def great_circle_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    (la1, lo1), (la2, lo2) = [(math.radians(x), math.radians(y)) for x, y in (a, b)]
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def auto_legs(origin: str | None, dest: str | None) -> tuple[list[dict], str | None]:
    """Returns ([{mode, distance_km}], warning)."""
    o, d = norm_country(origin), norm_country(dest)
    if not o or not d:
        return [{"mode": "road", "distance_km": DOMESTIC_KM}], (
            f"Location '{origin if not o else dest}' not recognised – assumed {DOMESTIC_KM} km by road")
    if o == d:
        return [{"mode": "road", "distance_km": DOMESTIC_KM}], None
    (la1, lo1, r1), (la2, lo2, r2) = COUNTRIES[o], COUNTRIES[d]
    gc = great_circle_km((la1, lo1), (la2, lo2))
    if r1 == r2 and gc < 3000:
        return [{"mode": "road", "distance_km": round(gc * 1.2)}], None
    return [{"mode": "road", "distance_km": PORT_KM}, {"mode": "sea", "distance_km": round(gc * 1.35)},
            {"mode": "road", "distance_km": PORT_KM}], None
