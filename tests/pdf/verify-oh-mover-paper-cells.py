"""Check text appearances painted inside each real Ohio source widget (PDF points), movers and nonresidents.

Copy of verify-oh-paper-cells.py for the part-year and nonresident packet: argv[1] is the IT 1040 bundle, argv[2] the
IT NRC, argv[3] a JSON file with "pages" ([source, index] pairs, source "bundle" or "nrc"), "status" (the CHK_PRIM_RES
value printed: "2" part-year, "3" nonresident) and "expected" (one {field: text} map per page). Spec:
spec/state/oh-mover-paper.yaml.
"""
import io
import json
import sys

from pypdf import PdfReader

sources = {"bundle": PdfReader(sys.argv[1], strict=True), "nrc": PdfReader(sys.argv[2], strict=True)}
filled = PdfReader(io.BytesIO(sys.stdin.buffer.read()), strict=True)
plan = json.load(open(sys.argv[3]))
pages, expected, status = plan["pages"], plan["expected"], "/" + plan["status"]
assert len(filled.pages) == len(pages) == len(expected) and not filled.get_fields()

for page, original, wanted in zip(filled.pages, [sources[source].pages[i] for source, i in pages], expected):
    assert not page.get("/Annots") and "FOR REVIEW ONLY" not in page.extract_text()
    fields = {}
    selected_statuses = {}
    for annotation in original["/Annots"]:
        widget = annotation.get_object()
        field = widget["/Parent"] if "/Parent" in widget else widget
        selected = {"CHK_FILING_STATUS": "/1", "CHK_PRIM_RES": status}.get(field.get("/T"))
        if selected and selected in widget["/AP"]["/N"]:
            x1, y1, x2, y2 = widget["/Rect"]
            selected_statuses[(min(x1, x2), min(y1, y2))] = widget["/AP"]["/N"][selected].get_data()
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
                    assert form.get_data() == appearance, "Expected original residency/Single selected mark"
                    del selected_statuses[corner]
            for name, (left, bottom, right, top) in fields.items():
                if abs(location[0] - left) < 0.2 and abs(location[1] - bottom) < 0.2:
                    assert name not in printed, name
                    # Only the new field appearance contributes text to this cell.
                    printed[name] = "".join(page.extract_xform_text(form).split())
    assert not selected_statuses, "Missing original residency/Single status widget"
    for key, value in wanted.items():
        assert printed.get(key, "") == value.replace(" ", ""), (key, printed.get(key, "missing"), value)
