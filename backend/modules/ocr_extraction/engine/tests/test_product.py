"""Product grouping and reuse of a confirmed answer."""
from extractor_core import product

CARTON = {"product": "carton", "material": "paper_cardboard", "form": "box", "function": "packaging", "unknown": False}


def _key(text, reading=CARTON, **over):
    return product.family_key({"description": text, "unit": "Piece", **over}, reading)


def test_same_product_with_other_wording_and_size_shares_a_key():
    assert _key("Inner Carton 250 GSM") == _key("Carton inner packaging 5-ply") is not None


def test_material_qualifier_unit_and_disposal_keep_lines_apart():
    base = _key("Inner carton")
    assert base != _key("Inner carton", {**CARTON, "material": "plastic"})
    assert base != _key("Inner carton recycled", {**CARTON, "qualifier": "recycled"})
    assert base != _key("Inner carton", unit="kg")
    assert base != _key("Inner carton", disposal_method="landfill")


def test_unclear_or_unsupported_readings_are_not_grouped():
    assert _key("Inner carton", {**CARTON, "unknown": True}) is None
    assert _key("Oxygen gas cylinder") is None                       # the reading names something the line does not
    assert _key("Carton freight", {**CARTON, "function": "service"}) is None


def test_match_key_falls_back_to_exact_wording_and_skips_unreadable_lines():
    assert product.match_key({"group_key": "a|count"}) == "g:a|count"
    assert product.match_key({"group_key": "a|count", "family": "carton|x"}) == "carton|x"
    assert product.match_key({"group_key": "a", "read_state": "unreadable"}) is None


def test_every_line_of_a_group_gets_the_representatives_product(monkeypatch):
    monkeypatch.setattr(product.describe, "lookup", lambda item: {**CARTON, "form": "folding box"} if "250" in item["description"] else None)
    rep, other = {"description": "Inner carton 250 GSM", "unit": "Piece"}, {"description": "Inner carton 300 GSM", "unit": "Piece"}
    product.tag([rep, other], rep)
    assert rep["family"] == other["family"] == _key("Inner carton", {**CARTON, "form": "box"})
