"""Regression controls for spec/federal/tax-table.yaml, using the actual annual IRS rows."""
import importlib.util
import json
from pathlib import Path
import sys
import unittest

sys.dont_write_bytecode = True

ROOT = Path(__file__).resolve().parents[2]
module = importlib.util.spec_from_file_location("annual_tax_table", ROOT / "scripts/verify-federal-tax-table.py")
verify = importlib.util.module_from_spec(module)
sys.modules[module.name] = verify
module.loader.exec_module(verify)


def rows(year):
    return json.loads((ROOT / f"tests/fixtures/tax-tables/{year}.json").read_text())


class AnnualTaxTable(unittest.TestCase):
    def test_header_year_cannot_substitute_for_matching_bands_and_amounts(self):
        current, old = rows("2026-draft"), rows("2025")
        self.assertEqual(verify.compare_rows(current, current)["differentCells"], 0)
        self.assertGreater(verify.compare_rows(current, old)["differentCells"], 0)
        mutually_consistent_old_sources = verify.compare_sources(old, old, current)
        self.assertEqual(mutually_consistent_old_sources["instructionsAgainstPublication"]["differentCells"], 0)
        self.assertGreater(mutually_consistent_old_sources["publicationAgainstFixture"]["differentCells"], 0)
        for col in range(6):
            changed = [*current]
            changed[1011] = current[1011].copy()
            changed[1011][col] += 1
            diff = verify.compare_rows(current, changed)
            self.assertEqual(diff["differentCells"], 1)
            self.assertEqual(diff["examples"][0]["column"], verify.COLUMNS[col])
        with self.assertRaisesRegex(ValueError, "row count"):
            verify.compare_rows(current, current[:-1])

    def test_transcribes_printed_panel_and_rejects_a_relabelled_column(self):
        # Final 2025 ordinary Tax Table, first panel of page 2 of Publication 1040.
        printed = """If line 15
(taxable                          And you are—
income) is—

At         But        Single    Married    Married    Head of
least      less                 filing     filing     a
           than                 jointly *  sepa-      house-
                                           rately     hold

                                   Your tax is—
        0          5         0          0          0         0
        5         15         1          1          1         1
       15         25         2          2          2         2"""
        self.assertEqual(verify.panel_rows(printed.splitlines()), rows("2025")[:3])
        with self.assertRaisesRegex(ValueError, "column header"):
            verify.panel_rows(printed.replace("Single    Married", "Married   Single").splitlines())
        with self.assertRaisesRegex(ValueError, "column header"):
            verify.panel_rows(printed.replace("jointly *  sepa-", "sepa-      jointly *").splitlines())
        with self.assertRaisesRegex(ValueError, "malformed"):
            verify.panel_rows((printed + "\n    25 50 4 4 4").splitlines())
        three_panels = "\n".join(line.ljust(72) * 3 for line in printed.splitlines())
        page = f"2025 Tax Table — Continued\n{three_panels}\n{verify.QSS}"
        self.assertEqual(verify.page_rows(page, 2025, False), rows("2025")[:3] * 3)
        with self.assertRaisesRegex(ValueError, "does not identify tax year 2026"):
            verify.page_rows(page, 2026, False)

    def test_draft_labels_survive_printer_metadata(self):
        self.assertFalse(verify.draft_marked("Draft Ok to Print"))
        press_header = "Userid: CPM Schema: tipx Leadpct: 100% Pt. size: 10 □  Draft □ Ok to Print"
        self.assertFalse(verify.draft_marked(press_header))
        self.assertTrue(verify.draft_marked(press_header + "\nDRAFT—DO NOT FILE"))
        self.assertTrue(verify.draft_marked(press_header.replace("□  Draft", "☒ Draft")))
        for label in ("DRAFT AS OF", "DO NOT FILE", "TREASURY/IRS AND OMB USE ONLY DRAFT"):
            self.assertTrue(verify.draft_marked(f"Draft Ok to Print\n{label}"))


if __name__ == "__main__":
    unittest.main()
