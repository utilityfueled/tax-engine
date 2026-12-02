"""Check text appearances painted inside each real Ohio source widget (PDF points)."""
import io
import sys

from pypdf import PdfReader

blank = PdfReader(sys.argv[1], strict=True)
filled = PdfReader(io.BytesIO(sys.stdin.buffer.read()), strict=True)
assert len(filled.pages) == 4 and not filled.get_fields()
expected = [
    {"TP_FN": "AVERY", "TP_LN": "PAYMENT", "TP_SSN": "900700311",
     "ADDRESS1": "PO BOX 761", "CITY": "COLUMBUS", "STATE": "OH", "ZIP": "43216",
     "COUNTY": "FRAN", "SD_NUM": "2503", "L1": "35000", "L3": "35000", "L4_EXEMPT": "1",
     "L4": "2400", "L5": "32600", "L7": "32600"},
    {"TP_SSN1": "900700311", "L7a": "32600", "L8A": "522", "L8C": "522", "L10": "522",
     "L13": "522", "L14": "600", "L17": "600", "L19": "600", "L20": "", "L21": "", "L22": "",
     "L23": "78", "L24": "0", "L26": "78", "PHONE_NUM": "6145550174", "SIGN_DATE": ""},
    {"TP_SSN1": "900700311", "SchedW_A": "600", "SchedW_B_L1_PS": "P", "SchedW_B_L1_EIN": "907000612",
     "SchedW_B_L1_WAGE": "35000", "SchedW_B_L1_FITW": "2000", "SchedW_B_L1_OHID": "07100412",
     "SchedW_B_L1_OHWAGE": "35000", "SchedW_B_L1_OHIT": "600"},
    {"TP_SSN1": "900700311"},
]
if "--saved-interview" in sys.argv:
    expected[0].update({"TP_FN": "JORDAN", "TP_MI": "A", "TP_LN": "EXAMPLE", "TP_SSN": "111223333"})
    for remaining in expected[1:]:
        remaining["TP_SSN1"] = "111223333"

for page, original, wanted in zip(filled.pages, [blank.pages[i] for i in [0, 1, 10, 11]], expected):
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
