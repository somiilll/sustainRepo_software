from modules.pilot.engine import figures


def test_tags_keep_periods_and_wrap_figures():
    tagged, values = figures.tag("Diesel, FY 2026-2027, April 2026 (entry version 4): 249,207 litres, 0.913 kg/L.", 1)
    assert "FY 2026-2027" in tagged and "April 2026" in tagged and "version 4" in tagged
    assert values == {"P1.1": "249,207", "P1.2": "0.913"}


def test_render_replaces_tokens_and_reports_typed_figures():
    _, values = figures.tag("Total 249,207 litres.", 1)
    raw = {"summary": "Diesel was [[P1.1=249,207]] litres, and 5,000 more.", "blocks": [{"rows": [["a", "[[P1.1]]"]], "sources": [1]}]}
    out, typed, bad = figures.render(raw, values)
    assert out["summary"].startswith("Diesel was 249,207 litres") and out["blocks"][0]["rows"][0][1] == "249,207" and out["blocks"][0]["sources"] == [1]
    assert typed == ["5,000"] and bad == []


def test_unknown_token_is_reported():
    _, _, bad = figures.render({"summary": "[[P9.9]]"}, {})
    assert bad == ["P9.9"]
