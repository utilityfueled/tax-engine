"""Check text appearances painted inside each real Ohio source widget (PDF points).

Generalized copy of verify-oh-private-w2-cells.py for the additive paper extensions: argv[2] is a JSON file with
"pages" (bundle page indexes) and "expected" (one {field: text} map per page). Spec:
spec/state/oh-w2-paper-extensions.yaml.
"""
import io
import json
import sys

from pypdf import PdfReader

blank = PdfReader(sys.argv[1], strict=True)
filled = PdfReader(io.BytesIO(sys.stdin.buffer.read()), strict=True)
plan = json.load(open(sys.argv[2]))
pages, expected = plan["pages"], plan["expected"]
assert len(filled.pages) == len(pages) == len(expected) and not filled.get_fields()

for page, original, wanted in zip(filled.pages, [blank.pages[i] for i in pages], expected):
    assert not page.get("/Annots") and "FOR REVIEW ONLY" not in page.extract_text()
    fields = {}
    selected_statuses = {}
    for annotation in original["/Annots"]:
        widget = annotation.get_object()
        field = widget["/Parent"] if "/Parent" in widget else widget
        if field.get("/T") in {"CHK_FILING_STATUS", "CHK_PRIM_RES"} and "/1" in widget["/AP"]["/N"]:
            x1, y1, x2, y2 = widget["/Rect"]
            selected_statuses[(min(x1, x2), min(y1, y2))] = widget["/AP"]["/N"]["/1"].get_data()
        if field.get("/T") in wanted:
            x1, y1, x2, y2 = widget["/Rect"]
            fields[field["/T"]] = (min(x1, x2), min(y1, y2), max(x1, x2), max(y1, y2))
    assert fields.keys() == wanted.keys()
    # Each pdf-lib flattened widget has a q/translation/rotation/Do/Q sequence.
    # Match the real drawn XObject origin to the original cell's lower left.
    stack, location, printed = [], (0, 0), {}
    for operands, operator in page.get_contents().operations:
        if operator == b"q":
            stack.append(location)
        elif operator == b"Q":
            location = stack.pop()
        elif operator == b"cm":
            location = (location[0] + operands[4], location[1] + operands[5])
        elif operator == b"Do":
            form = page["/Resources"]["/XObject"][operands[0]]
            for corner, appearance in list(selected_statuses.items()):
                if abs(location[0] - corner[0]) < 0.02 and abs(location[1] - corner[1]) < 0.02:
                    assert form.get_data() == appearance, "Expected original Resident/Single selected mark"
                    del selected_statuses[corner]
            for name, (left, bottom, right, top) in fields.items():
                if abs(location[0] - left) < 0.2 and abs(location[1] - bottom) < 0.2:
                    assert name not in printed, name
                    # Only the new field appearance contributes text to this cell.
                    printed[name] = "".join(page.extract_xform_text(form).split())
    assert not selected_statuses, "Missing original Resident/Single status widget"
    for key, value in wanted.items():
        assert printed.get(key, "") == value.replace(" ", ""), (key, printed.get(key, "missing"), value)
