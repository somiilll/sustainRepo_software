"""Step 1 - turn any upload into either spreadsheet TABLES or document PAGES.

Spreadsheets: every sheet (hidden ones too, flagged), merged cells filled, several tables per sheet found,
title lines above a table kept as context, 2-row headers joined.
Documents: PDF pages (text layer + image) or a photo/scan, EXIF-rotated, contrast-fixed, quality-checked.
"""
from __future__ import annotations

import base64
import csv
import datetime
import hashlib
import io
import re
from dataclasses import dataclass, field
from pathlib import Path

from .units import normalize_unit, parse_number

SHEET_EXT = {".xlsx", ".xlsm", ".xls", ".csv", ".tsv"}
DOC_EXT = {".pdf", ".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff", ".bmp", ".gif", ".avif", ".heic", ".heif"}


def file_kind(path: str | Path) -> str:
    ext = Path(path).suffix.lower()
    if ext in SHEET_EXT:
        return "sheet"
    if ext in DOC_EXT:
        return "document"
    return "unsupported"


def file_hash(path: str | Path) -> str:
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# =============================================================================== spreadsheets
@dataclass
class Table:
    sheet: str
    header: list[str]
    rows: list[list]                      # raw cell values below the header
    first_row: int                        # 1-based Excel row number of rows[0]
    title_lines: list[str] = field(default_factory=list)
    hidden_sheet: bool = False
    row_nums: list[int] = field(default_factory=list)      # Excel row number of each entry of rows
    meta_rows: list[int] = field(default_factory=list)     # Excel rows holding this table's header and title lines
    own_header: list[str] = field(default_factory=list)    # two-row headers: each column's own name, without the group name
    grouped: bool = False                 # header read from group / name / unit rows

    @property
    def ncols(self) -> int:
        return len(self.header)


def _cell_str(v) -> str:
    if v is None:
        return ""
    if hasattr(v, "strftime"):
        return v.strftime("%Y-%m-%d")
    return str(v).strip()


def _nonempty(row) -> int:
    return sum(1 for v in row if _cell_str(v))


def _numeric_cells(row) -> int:
    return sum(1 for v in row if isinstance(v, (int, float)) and not isinstance(v, bool) or
               (isinstance(v, str) and parse_number(v) is not None and not any(c.isalpha() for c in v.replace("Rs", "").replace("INR", ""))))


_PERIOD_WORDS = re.compile(r"\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s\-']*\d{2,4}\b|\bfy\s*'?\d{2,4}(?:\s*[-/]\s*\d{2,4})?", re.I)
_YEAR = re.compile(r"(?:19|20)\d{2}")
_LOOSE_NUMBER = re.compile(r"(?<![\w.])\d[\d,]*(?:\.\d+)?(?![\w])")


def _data_like(v) -> bool:
    """A cell that carries a measurement ('Paper 100', '2000 l', 'Rs 500') is data, never a column title.
    Years, months and financial years ('Apr-25', 'FY 2025-26') are fine in titles."""
    if isinstance(v, bool) or hasattr(v, "strftime"):
        return False
    s = _cell_str(v)
    s = s[:-2] if isinstance(v, float) and s.endswith(".0") else s
    return not _YEAR.fullmatch(s) and bool(_LOOSE_NUMBER.search(_PERIOD_WORDS.sub(" ", s)))


def _is_number_cell(v) -> bool:
    if isinstance(v, bool) or hasattr(v, "strftime"):
        return False
    return isinstance(v, (int, float)) or bool(re.fullmatch(r"-?\d[\d,.]*", _cell_str(v)))


def _vocab_hits(row) -> int:
    """Cells that are column titles we know ('Qty', 'Amount (Rs)', 'Apr-25')."""
    from .layout import ROLE_ALIASES, _clean_header          # late import: layout imports this module
    from .periods import parse_month
    known = {a for aliases in ROLE_ALIASES.values() for a in aliases}
    return sum(1 for v in row if isinstance(v, str) and (_clean_header(v) in known or (parse_month(v, None) or "").startswith(("????", "20"))))


def _title_evidence(row) -> bool:
    """Weighs several signals instead of one rule: a row of titles may hold years, a 1..12 month sequence or 'Scope 1';
    a row of data ('Paper 100', 'Electricity | 1200 | kWh') may not."""
    cells = [v for v in row if _cell_str(v)]
    nums = [v for v in cells if _is_number_cell(v)]
    ints = sorted(int(float(str(v).replace(",", ""))) for v in nums if float(str(v).replace(",", "")).is_integer())
    stray = [v for v in nums if not _YEAR.fullmatch(str(int(float(str(v).replace(",", "")))) if float(str(v).replace(",", "")).is_integer() else "x")]
    in_sequence = len(ints) >= 3 and ints == list(range(ints[0], ints[0] + len(ints)))
    if stray and not in_sequence:
        return False
    data = sum(1 for v in cells if not _is_number_cell(v) and _data_like(v))
    return not (data / max(len(cells), 1) >= 0.5 and _vocab_hits(row) < data)


def _header_like(row, nxt) -> bool:
    if not _title_evidence(row):
        return False
    ne = _nonempty(row)
    if ne < 2 or len({_cell_str(v) for v in row if _cell_str(v)}) < 2:     # a merged title repeats one value
        return False
    text = sum(1 for v in row if _cell_str(v) and not isinstance(v, (int, float)) and not hasattr(v, "strftime"))
    return text / ne >= 0.6 and nxt is not None and (_numeric_cells(nxt) >= 1 or _nonempty(nxt) >= 2)


def _grid_from_openpyxl(ws) -> list[list]:
    grid = [list(r) for r in ws.iter_rows(values_only=True)]
    for mr in list(ws.merged_cells.ranges):          # fill merged areas with the top-left value
        v = ws.cell(mr.min_row, mr.min_col).value
        for r in range(mr.min_row, mr.max_row + 1):
            for c in range(mr.min_col, mr.max_col + 1):
                if r - 1 < len(grid) and c - 1 < len(grid[r - 1]):
                    grid[r - 1][c - 1] = v
    return grid


def _is_table_header(cells: list) -> bool:
    """Titles of a table of its own: a quantity or amount column, and a date or description column."""
    from .layout import ROLE_ALIASES, _clean_header          # late import: layout imports this module
    names = {_clean_header(v) for v in cells if isinstance(v, str)}
    has = lambda *roles: any(names & set(ROLE_ALIASES[r]) for r in roles)   # noqa: E731
    return not _numeric_cells(cells) and has("quantity", "amount") and has("description", "date", "period")


def _is_label_block(rows: list[list]) -> bool:
    """'Bill No | WB-7781' and 'Period | Jun-25 to Jul-25': label and value pairs, not columns of data."""
    from .layout import ROLE_ALIASES, _clean_header          # late import: layout imports this module
    columns = {a for role in ("description", "quantity", "amount") for a in ROLE_ALIASES[role]}
    return all(_nonempty(r) <= 2 for r in rows) and not any(_clean_header(v) in columns for v in rows[0] if isinstance(v, str)) \
        and any("period" in _cell_str(v).lower() for r in rows for v in r)


def split_side_by_side(grid: list[list]) -> list[list[list]]:
    """Two tables with an empty column between them -> one grid each. Row and column positions stay the same."""
    width = max((len(r) for r in grid), default=0)
    used = [any(c < len(r) and _cell_str(r[c]) for r in grid) for c in range(width)]
    for gap in range(1, width - 1):
        if used[gap] or not any(used[:gap]) or not any(used[gap + 1:]):
            continue
        if any(_is_table_header(r[:gap]) and _is_table_header(r[gap + 1:]) for r in grid[:40]):
            left = [r[:gap] + [None] * len(r[gap:]) for r in grid]
            right = [[None] * len(r[:gap + 1]) + r[gap + 1:] for r in grid]
            return [left, *split_side_by_side(right)]
    return [grid]


def _unit_of(v) -> str | None:
    s = _cell_str(v).strip("()[] ")
    return s if s and normalize_unit(s) else None


def _grouped_heading(grid: list[list], i: int) -> tuple[list[str], list[str], int] | None:
    """Heading rows ending in a row of units ('Withdrawal' / 'Tanker' / 'Litres') -> (headers, own names, rows used)."""
    rows = [grid[i]]
    while i + len(rows) < len(grid) and len(rows) < 4:
        r = grid[i + len(rows)]
        if _nonempty(r) < 2 or _numeric_cells(r):
            break
        rows.append(r)
    end = i + len(rows)
    if len(rows) < 2 or end >= len(grid) or not _numeric_cells(grid[end]):
        return None
    below = [(c, v) for c, v in enumerate(rows[-1]) if _cell_str(v) and _cell_str(v) != _cell_str(rows[0][c])]
    if len(below) < 2 or not all(_unit_of(v) for _c, v in below):
        return None
    cells = [[_cell_str(v) for v in r] for r in rows[:-1]]
    for upper, lower in zip(cells, cells[1:]):          # a group title covers the named columns to its right
        for c in range(1, len(upper)):
            upper[c] = upper[c] or (upper[c - 1] if lower[c] else "")
    units = dict(below)
    header, own = [], []
    for c in range(len(rows[0])):
        parts = list(dict.fromkeys(r[c] for r in cells if r[c]))
        name, unit = " - ".join(parts), _unit_of(units.get(c))
        header.append(f"{name} ({unit})" if name and unit else name or unit or "")
        own.append(parts[-1] if parts else "")
    return header, own, len(rows)


def tables_from_grid(sheet: str, grid: list[list], hidden: bool) -> list[Table]:
    width = max((len(r) for r in grid), default=0)
    grid = [list(r) + [None] * (width - len(r)) for r in grid]
    # drop columns that are empty everywhere
    keep = [c for c in range(width) if any(_cell_str(r[c]) for r in grid)]
    grid = [[r[c] for c in keep] for r in grid]
    tables: list[Table] = []
    i, n = 0, len(grid)
    titles: list[str] = []
    title_rows: list[int] = []
    while i < n:
        row = grid[i]
        if _nonempty(row) == 0:
            i += 1
            continue
        nxt = next((grid[j] for j in range(i + 1, min(i + 3, n)) if _nonempty(grid[j])), None)
        if not _header_like(row, nxt):
            distinct = list(dict.fromkeys(_cell_str(v) for v in row if _cell_str(v)))
            if len(distinct) <= 2:
                titles.append(" ".join(distinct))
                title_rows.append(i + 1)
            i += 1
            continue
        header = [_cell_str(v) for v in row]
        header_rows = [i + 1]
        own = list(header)
        j = i + 1
        heading = _grouped_heading(grid, i)
        if heading:
            header, own, used = heading
            header_rows = list(range(i + 1, i + used + 1))
            j = i + used
        # two-row header: next row also mostly text and the one after has numbers
        elif j < n and _nonempty(grid[j]) >= 2 and _numeric_cells(grid[j]) == 0 and j + 1 < n and _numeric_cells(grid[j + 1]) >= 1:
            sub = [_cell_str(v) for v in grid[j]]
            own = [b or a for a, b in zip(header, sub)]
            header = [(f"{a} {b}".strip() if a != b else a) for a, b in zip(header, sub)]
            header_rows.append(j + 1)
            j += 1
        start = j
        body, nums = [], []
        blank_run = 0
        while j < n:
            r = grid[j]
            if _nonempty(r) == 0:
                blank_run += 1
                if blank_run >= 2:
                    break
                j += 1
                continue
            # a new header-like row starts the next table
            nxt2 = next((grid[k] for k in range(j + 1, min(j + 3, n)) if _nonempty(grid[k])), None)
            if body and _numeric_cells(r) == 0 and _header_like(r, nxt2) and _nonempty(r) >= max(2, _nonempty(row) // 2):
                break
            blank_run = 0
            body.append(r)
            nums.append(j + 1)
            j += 1
        i = j
        if body and _is_label_block([row, *body]):      # kept as title lines of the table below
            titles += [" ".join(_cell_str(v) for v in r if _cell_str(v)) for r in (row, *body)]
            title_rows += [*header_rows, *nums]
            continue
        if body:
            tables.append(Table(sheet, header, body, nums[0], titles[-3:], hidden, nums, header_rows + title_rows[-3:], own, bool(heading)))
        titles, title_rows = [], []
    return tables


def read_grids(path: str | Path) -> list[tuple[str, list[list], bool]]:
    """[(sheet name, raw cell grid, hidden)] - row i of a grid is Excel row i + 1."""
    p = Path(path)
    ext = p.suffix.lower()
    if ext in (".csv", ".tsv"):
        raw = p.read_bytes()
        text = None
        for enc in ("utf-8-sig", "cp1252", "latin-1"):
            try:
                text = raw.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        delim = "\t" if ext == ".tsv" else ","
        if ext == ".csv" and text:
            try:
                delim = csv.Sniffer().sniff(text[:5000], delimiters=",;|\t").delimiter
            except csv.Error:
                pass
        return [(p.stem, [row for row in csv.reader(io.StringIO(text or ""), delimiter=delim)], False)]
    if ext == ".xls":
        import pandas as pd
        return [(name, df.where(df.notna(), None).values.tolist(), False)       # needs xlrd
                for name, df in pd.read_excel(p, sheet_name=None, header=None).items()]
    import openpyxl
    wb = openpyxl.load_workbook(p, data_only=True)
    return [(ws.title, _grid_from_openpyxl(ws), ws.sheet_state != "visible") for ws in wb.worksheets]


def _calamine_value(v):
    if v == "":
        return None
    if isinstance(v, float) and v.is_integer():
        return int(v)
    if type(v) is datetime.date:
        return datetime.datetime(v.year, v.month, v.day)
    return v


def read_preview_grids(path: str | Path) -> list[tuple[str, list[list], bool]]:
    """Same shape as read_grids through a much faster reader, for the quick look at facility names before a job starts."""
    if Path(path).suffix.lower() in (".csv", ".tsv"):
        return read_grids(path)
    try:
        from python_calamine import CalamineWorkbook
        wb, out = CalamineWorkbook.from_path(str(path)), []
        for name in wb.sheet_names:
            sheet = wb.get_sheet_by_name(name)
            grid = [[_calamine_value(v) for v in row] for row in sheet.to_python(skip_empty_area=False)]
            for (r0, c0), (r1, c1) in sheet.merged_cell_ranges or []:      # fill merged areas with the top-left value
                if r0 < len(grid) and c0 < len(grid[r0]):
                    for r in range(r0, min(r1 + 1, len(grid))):
                        for c in range(c0, min(c1 + 1, len(grid[r]))):
                            grid[r][c] = grid[r0][c0]
            out.append((name, grid, False))
        return out
    except Exception:                       # a file the fast reader cannot open is read the usual way
        return read_grids(path)


def read_tables(path: str | Path) -> list[Table]:
    return [t for name, grid, hidden in read_grids(path) for t in tables_from_grid(name, grid, hidden)]


def non_empty_rows(grid: list[list]) -> list[tuple[int, list]]:
    """[(Excel row number, cells)] for every row that holds anything."""
    return [(i + 1, r) for i, r in enumerate(grid) if _nonempty(r)]


# =============================================================================== documents
@dataclass
class Page:
    index: int                 # 0-based
    jpeg_b64: str
    text: str                  # PDF text layer ('' for scans/photos)
    width: int
    height: int
    quality: dict


def _quality(img) -> dict:
    from PIL import ImageFilter, ImageStat
    g = img.convert("L")
    small = g.copy()
    small.thumbnail((1200, 1200))
    edges = ImageStat.Stat(small.filter(ImageFilter.FIND_EDGES)).stddev[0]
    contrast = ImageStat.Stat(small).stddev[0]
    issues = []
    if min(img.size) < 700:
        issues.append("low resolution")
    if edges < 9:
        issues.append("blurry")
    if contrast < 25:
        issues.append("low contrast")
    return {"edge_score": round(edges, 1), "contrast": round(contrast, 1), "issues": issues}


def _prep_image(img):
    from PIL import ImageOps
    img = ImageOps.exif_transpose(img)
    if img.mode not in ("RGB", "L"):
        img = img.convert("RGB")
    q = _quality(img)
    if "low contrast" in q["issues"]:
        img = ImageOps.autocontrast(img.convert("RGB"), cutoff=1)
    img = img.convert("RGB")
    img.thumbnail((2000, 2000))
    return img, q


def _b64(img) -> str:
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return base64.b64encode(buf.getvalue()).decode()


def read_pages(path: str | Path, max_pages: int = 10) -> tuple[list[Page], list[str]]:
    """Returns (pages, warnings)."""
    from PIL import Image
    p = Path(path)
    warnings: list[str] = []
    pages: list[Page] = []
    if p.suffix.lower() == ".pdf":
        import fitz
        doc = fitz.open(p)
        if len(doc) > max_pages:
            warnings.append(f"PDF has {len(doc)} pages - only the first {max_pages} were read")
        for i in range(min(len(doc), max_pages)):
            page = doc.load_page(i)
            text = page.get_text("text").strip()
            pix = page.get_pixmap(dpi=150 if text else 200)
            img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
            img, q = _prep_image(img)
            pages.append(Page(i, _b64(img), text, img.width, img.height, q))
        return pages, warnings
    if p.suffix.lower() in (".heic", ".heif"):
        try:
            import pillow_heif  # type: ignore
            pillow_heif.register_heif_opener()
        except ImportError:
            raise ValueError("HEIC photos need the pillow-heif package - or export the photo as JPG")
    img = Image.open(p)
    frames = getattr(img, "n_frames", 1)
    for i in range(min(frames, max_pages)):
        if frames > 1:
            img.seek(i)
        im, q = _prep_image(img.copy())
        pages.append(Page(i, _b64(im), "", im.width, im.height, q))
    return pages, warnings
