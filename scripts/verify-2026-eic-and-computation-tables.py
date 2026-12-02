#!/usr/bin/env python3
"""Reconcile final Publication 1040 pp. 14–27 against the engine test fixtures."""
import argparse
from decimal import Decimal
from hashlib import sha256
import json
from pathlib import Path
import re

from pypdf import PdfReader


ROOT = Path(__file__).resolve().parents[1]
NUM = r"(?:0|[1-9]\d{0,2}(?:,\d{3})*)"
COLUMNS = ["lowerInclusive", "upperExclusive", "nonjoint0", "nonjoint1", "nonjoint2", "nonjoint3",
           "joint0", "joint1", "joint2", "joint3"]
FILING_STATUSES = {"A": "Single", "B": "Married filing jointly or Qualifying surviving spouse",
                  "C": "Married filing separately", "D": "Head of household"}
BAND = re.compile(rf"(At least|Over) \$({NUM})(?: but not over \$({NUM}))? \$ × (\d+)% "
                  rf"\((0\.\d+)\) \$ \$ ({NUM}\.\d{{2}}) \$")
NOTE = re.compile(rf"(\*+) If the amount you are looking up from the worksheet is at least \$({NUM}) "
                  rf"but less than \$({NUM}), and you have (no|one|two|three) (qualifying child(?:ren)? who "
                  rf"ha(?:ve|s) (?:a )?valid SSNs?), your credit is \$({NUM})\. If the amount you are looking "
                  r"up from the worksheet is \$\3 or more, and you have \4 \5, you can’t take the credit\.")
MFS = "★ Use this column if your filing status is married filing separately and you qualify to claim the EIC."
STATUS_HEADER = ["And your filing status is–", "If the amount you Single, head of household, Married filing jointly and you",
                 "are looking up from or qualifying surviving have–", "the worksheet is– spouse★ and you have–",
                 "0 1 2 3 0 1 2 3", "At least But less Your credit is– Your credit is–", "than"]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def flat(text):
    return " ".join(text.split())


def computation_sections(pages):
    groups = {}
    active = None
    for text in pages:
        for raw in text.splitlines():
            line = flat(raw)
            if line.startswith("Section "):
                section = re.fullmatch(r"Section ([A-D])—Use if your filing status is (.+?)\. Complete the row below.*", line)
                require(section and FILING_STATUSES[section[1]] == section[2], f"Changed worksheet heading: {line}")
                active = section[1]
                require(active not in groups, f"Repeated section {active}")
                groups[active] = []
            elif line.startswith(("At least $", "Over $")):
                band = BAND.fullmatch(line)
                require(active and band, f"Unrecognized worksheet band: {line}")
                qualifier, lower, upper, percent, rate, subtraction = band.groups()
                lower = lower.replace(",", "")
                upper = upper.replace(",", "") if upper else None
                rows = groups[active]
                require(Decimal(percent) / 100 == Decimal(rate), "Inconsistent printed percentage and multiplier")
                require((not rows and qualifier == "At least" and lower == "100000") or
                        (rows and qualifier == "Over" and rows[-1][1] == lower), f"Discontinuous section {active}")
                rows.append([lower, upper, rate, subtraction.replace(",", "")])
    require(list(groups) == list(FILING_STATUSES), "Incomplete or reordered worksheet sections")
    for section, rows in groups.items():
        require(len(rows) == (6 if section == "B" else 5) and rows[-1][1] is None, f"Incomplete section {section}")
    return groups


def eic_table(pages):
    rows = {}
    partials = []
    for page_number, text in enumerate(pages, 16):
        lines = text.splitlines()
        header = next((i for i, row in enumerate(lines) if "And your filing status is" in row), None)
        require(header is not None, f"Missing EIC heading on page {page_number}")
        for raw, label in zip(lines[header:header + len(STATUS_HEADER)], STATUS_HEADER):
            require(flat(raw) == f"{label} {label}", f"Changed EIC headings on page {page_number}: {raw}")
        require(flat(text).count(MFS) == 1, f"Missing separately filing eligibility footnote on page {page_number}")
        notes = {marker: (low.replace(",", ""), cutoff.replace(",", ""), ["no", "one", "two", "three"].index(children), credit)
                 for marker, low, cutoff, children, _, credit in NOTE.findall(flat(text))}
        require(len(notes) == len(re.findall(r"\*+ If the amount", flat(text))), f"Unrecognized EIC footnote on page {page_number}")
        used = set()
        for line in lines[header + len(STATUS_HEADER):]:
            cells = line.split()
            if not cells or not re.fullmatch(NUM, cells[0]) or len(cells) < 2 or not re.fullmatch(NUM, cells[1]):
                continue
            require(len(cells) in (10, 20), f"Incomplete EIC row on page {page_number}: {line}")
            for start in range(0, len(cells), 10):
                lower, upper, *credits = cells[start:start + 10]
                lower, upper = lower.replace(",", ""), upper.replace(",", "")
                require(int(lower) not in rows, f"Duplicate interval {lower}")
                for column, value in enumerate(credits):
                    if value in notes:
                        low, cutoff, child_index, credit = notes[value]
                        require(value not in used and low == lower and column % 4 == child_index and
                                int(low) < int(cutoff) < int(upper), f"Misplaced starred credit at {lower}, column {column}")
                        partials.append({"lower": lower, "cutoff": cutoff, "column": column, "credit": credit})
                        credits[column] = credit
                        used.add(value)
                    else:
                        require(re.fullmatch(NUM, value), f"Unexpected EIC cell at {lower}, column {column}")
                        credits[column] = value.replace(",", "")
                rows[int(lower)] = [lower, upper, *credits]
        require(set(notes) == used, f"Unused EIC footnote on page {page_number}")
    ordered = [rows[key] for key in sorted(rows)]
    require(len(ordered) == 1405 and len(partials) == 8 and len({n["column"] for n in partials}) == 8, "Incomplete EIC table")
    for index, row in enumerate(ordered):
        require(row[:2] == [str(max(1, index * 50)), str((index + 1) * 50)], f"Changed EIC interval {row[:2]}")
    return ordered, sorted(partials, key=lambda partial: int(partial["lower"]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("publication", type=Path, help="Retained final IRS 2026 Publication 1040 PDF")
    args = parser.parse_args()
    pdf = PdfReader(args.publication)
    require(len(pdf.pages) == 28, "Unexpected PDF page count")
    cover = flat(pdf.pages[0].extract_text(extraction_mode="layout")).replace("□ Draft □ Ok to Print", "")
    require("Publication 1040 (2026) Catalog Number 46895T" in cover and
            not re.search(r"\bdraft\b|do not file", cover, re.I), "Expected the final annual Publication 1040 cover")
    worksheets = computation_sections([page.extract_text(extraction_mode="layout") for page in pdf.pages[13:15]])
    expected = json.loads((ROOT / "tests/fixtures/tax-tables/computation-worksheets.json").read_text())["2026"]
    require(worksheets == expected, "Printed tax worksheet boundaries, multipliers or subtractions differ from the annual fixture")
    rows, partials = eic_table([page.extract_text(extraction_mode="layout") for page in pdf.pages[15:27]])
    eic = json.loads((ROOT / "tests/fixtures/eic-table-2026.json").read_text())
    require(eic["columns"] == COLUMNS and eic["rows"] == rows and eic["partialIntervals"] == partials,
            "Printed EIC income intervals, credit cells, column order or starred cutoffs differ from the annual fixture")
    digest = sha256(args.publication.read_bytes()).hexdigest()
    require(eic["sourceSha256"] == digest, "Review the revised source PDF before updating the annual fixture")
    print(json.dumps({"year": 2026, "publicationSha256": digest, "eicRows": len(rows), "eicCredits": len(rows) * 8,
                      "partialIntervals": partials, "worksheetBandsBySection": {key: len(rows) for key, rows in worksheets.items()},
                      "worksheetFilingStatuses": FILING_STATUSES}, indent=2))


if __name__ == "__main__":
    main()
