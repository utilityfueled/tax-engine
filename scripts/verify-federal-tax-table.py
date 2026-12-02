#!/usr/bin/env python3
"""Compare the ordinary tax table in two independently retained IRS PDFs with the year's checked rows.

Run with the pypdf version from requirements-test.txt. This offline command reads files only.
A difference between the current year’s final publication, instructions, or transcribed rows requires review. Even a complete match does not certify source provenance or change filing status.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys

from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]
COLUMNS = ("atLeast", "lessThan", "single", "marriedJointly", "marriedSeparately", "headOfHousehold")
NUMERIC = re.compile(r"(?:0|[1-9]\d{0,2}(?:,\d{3})*)")
QSS = "* This column must also be used by a qualifying surviving spouse."
HEADERS = ("Atleast", "Butlessthan", "Single", "Marriedfilingjointly*", "Marriedfilingseparately", "Headofhousehold")
WORKSHEET_NOTE = ("$100,000", "or over", "use the Tax", "Computation", "Worksheet")


def draft_marked(text):
    # Official final PDF press metadata may say "Draft Ok to Print" outside the cropped page.
    without_press_boxes = re.sub(r"□\s*Draft\s*□\s*Ok to Print", "", text)
    return re.search(r"\bdraft\b|do not file", without_press_boxes.replace("Draft Ok to Print", ""), re.IGNORECASE)


def panel_rows(lines):
    """The IRS prints three side-by-side panels. Read one in printed order, including all labels."""
    body_start = next((i for i, line in enumerate(lines) if line.strip() == "Your tax is—"), None)
    if body_start is None:
        raise ValueError("missing printed tax-column heading")
    headings = [line for line in lines[:body_start] if line.strip()][-4:]
    labels = list(re.finditer(r"At|But|Single|Married|Head of", headings[0])) if headings else []
    edges = [m.start() for m in labels]
    columns = []
    for left, right in zip(edges, [*edges[1:], None]):
        text = "".join("".join(line[left:right].split()) for line in headings).replace("-", "")
        columns.append(text.replace("Headofahousehold", "Headofhousehold"))
    if tuple(columns) != HEADERS:
        raise ValueError("changed income or filing-status column header")
    rows = []
    for line in (line.strip() for line in lines[body_start+1:] if line.strip()):
        cells = line.split()
        if line == "(Continued)" or line in WORKSHEET_NOTE:
            continue
        if len(cells) == 1 and NUMERIC.fullmatch(line) and int(line.replace(",", "")) % 1000 == 0:
            continue  # The stand-alone thousand-dollar subheadings are not data cells.
        if len(cells) != 6 or not all(NUMERIC.fullmatch(v) for v in cells):
            raise ValueError(f"malformed printed row: {line[:90]}")
        rows.append([int(v.replace(",", "")) for v in cells])
    return rows


def page_rows(text, year, first):
    lines = text.splitlines()
    start = next((i for i, line in enumerate(lines) if "If line 15" in line and "And you are" not in line), None)
    if start is None or QSS not in text:
        raise ValueError("missing printed income table or qualifying-surviving-spouse column reference")
    title = "\n".join(lines[:start])
    if first:
        matches_year = re.search(rf"(?m)^\s*{year}\s+See the instructions for line 16", title)
    else:
        matches_year = re.search(rf"(?m)^\s*{year} Tax Table\s*[—–-]\s*Continued\s*$", title)
    if not matches_year:
        raise ValueError(f"printed ordinary table does not identify tax year {year}")
    ends = next(i for i, line in enumerate(lines[start:], start) if QSS in line)
    columns = [m.start() for m in re.finditer(r"If line 15", lines[start])]
    if len(columns) != 3:
        raise ValueError("unexpected printed panel count")
    rows = []
    for left, right in zip(columns, [*columns[1:], None]):
        rows.extend(panel_rows([line[left:right] for line in lines[start:ends]]))
    return rows


def table_start(reader, year):
    def destinations(outline):
        for item in outline:
            if isinstance(item, list):
                yield from destinations(item)
            elif item.title.strip() == f"{year} Tax Table":
                yield reader.get_destination_page_number(item)
    matches = list(destinations(reader.outline))
    if len(matches) != 1 or matches[0] < 0:
        raise ValueError(f"expected the unique IRS bookmark for the {year} Tax Table")
    return matches[0]


def extract(path, year, role):
    with path.open("rb") as file:
        digest = hashlib.file_digest(file, "sha256").hexdigest()
        file.seek(0)
        reader = PdfReader(file)
        cover = " ".join(reader.pages[0].extract_text().split())
        expected = "Publication 1040" if role == "publication" else "Instructions for Form 1040"
        if draft_marked(cover) or not re.search(rf"{expected}\s*\({year}\)", cover):
            raise ValueError(f"{role}: expected final {year} {expected} cover")
        start = table_start(reader, year)
        rows = []
        worksheet = re.compile(rf"(?m)^\s*{year} Tax Computation Worksheet\s*[—–-]\s*Line 16\s*$")
        for index in range(start, len(reader.pages)):
            text = reader.pages[index].extract_text(extraction_mode="layout")
            if draft_marked(text):
                raise ValueError(f"{role}: draft page {index + 1}")
            if worksheet.search(text):
                break
            try:
                rows.extend(page_rows(text, year, index == start))
            except ValueError as exc:
                raise ValueError(f"{role} page {index + 1}: {exc}") from exc
        else:
            raise ValueError(f"{role}: missing annual line 16 Tax Computation Worksheet after the table")
        expected_lower = 0
        for lower, upper, *_ in rows:
            if lower != expected_lower or upper <= lower:
                raise ValueError(f"{role}: discontinuous or invalid income band at {lower}, expected {expected_lower}")
            expected_lower = upper
        if expected_lower != 100000 or len(rows) != 2062:
            raise ValueError(f"{role}: incomplete ordinary table, {len(rows)} rows ending at {expected_lower}")
        return rows, {"pdfSha256": digest, "firstPage": start + 1, "lastPage": index}


def compare_rows(reference, candidate):
    if len(reference) != len(candidate):
        raise ValueError(f"row count changed: {len(reference)} vs {len(candidate)}")
    examples = []
    count = 0
    for expected, actual in zip(reference, candidate, strict=True):
        for name, want, got in zip(COLUMNS, expected, actual, strict=True):
            if want != got:
                count += 1
                if len(examples) < 5:
                    examples.append({"atLeast": expected[0], "column": name, "expected": want, "actual": got})
    return {"differentCells": count, "examples": examples}


def compare_sources(instructions, publication, expected):
    return {
        "instructionsAgainstPublication": compare_rows(publication, instructions),
        "publicationAgainstFixture": compare_rows(expected, publication),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--year", type=int, choices=(2025, 2026), required=True)
    parser.add_argument("--instructions", type=Path, required=True, help="final IRS Instructions for Form 1040 PDF")
    parser.add_argument("--publication", type=Path, required=True, help="final IRS Publication 1040 PDF")
    args = parser.parse_args()
    instructions, ipdf = extract(args.instructions, args.year, "instructions")
    publication, ppdf = extract(args.publication, args.year, "publication")
    reference = str(args.year)
    fixture = ROOT / f"tests/fixtures/tax-tables/{reference}.json"
    fixture_bytes = fixture.read_bytes()
    comparisons = compare_sources(instructions, publication, json.loads(fixture_bytes))
    print(json.dumps({"taxYear": args.year, "instructions": ipdf, "publication": ppdf, "fixture": reference,
                      "fixtureSha256": hashlib.sha256(fixture_bytes).hexdigest(),
                      "incomeBands": len(publication), "taxCells": len(publication) * 4, **comparisons}, indent=2))
    return int(any(result["differentCells"] for result in comparisons.values()))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError) as error:
        sys.exit(str(error))
