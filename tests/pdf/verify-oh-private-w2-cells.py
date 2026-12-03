"""Check text appearances painted inside each real Ohio source widget (PDF points)."""
import io
import sys

from pypdf import PdfReader

blank = PdfReader(sys.argv[1], strict=True)
filled = PdfReader(io.BytesIO(sys.stdin.buffer.read()), strict=True)
assert not filled.get_fields()
page_indices = [0, 1, 10, 11]
statuses = {"CHK_FILING_STATUS": "/1", "CHK_PRIM_RES": "/1"}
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
if "--saved-interview" in sys.argv or "--joint" in sys.argv:
    expected[0].update({"TP_FN": "JORDAN", "TP_MI": "A", "TP_LN": "EXAMPLE", "TP_SSN": "111223333"})
    for remaining in expected[1:]:
        remaining["TP_SSN1"] = "111223333"

if "--joint" in sys.argv and "--child" not in sys.argv:
    wages, owner = sys.argv[-2:]
    assert owner in ("primary", "spouse")
    assert wages in ("34250", "35000")
    credit = wages == "34250"
    taxable, gross, liability, refund = ("29450", "436", "396", "204") if credit else ("30200", "456", "456", "144")
    statuses.update({"CHK_FILING_STATUS": "/2", "CHK_SP_RES": "/1"})
    expected[0].update({"SP_FN": "CASEY", "SP_MI": "J", "SP_LN": "RIVER", "SP_SSN": "234567888", "SP_SSN_SEP": "",
                        "L1": wages, "L3": wages, "L4_EXEMPT": "2", "L4": "4800", "L5": taxable, "L7": taxable})
    expected[1].update({"L7a": taxable, "L8A": gross, "L8C": gross, "L9": "40" if credit else "0",
                        "L10": liability, "L13": liability, "L23": refund, "L26": refund})
    expected[2].update({"SchedW_B_L1_PS": "P" if owner == "primary" else "S", "SchedW_B_L1_WAGE": wages, "SchedW_B_L1_OHWAGE": wages})
    text = filled.pages[1].extract_text()
    assert "Primary signature" in text and "Spouse’s signature" in text
    if "--working" in sys.argv:
        pay = "--balance" in sys.argv
        withholding = "288" if pay else "600"
        total, first_batch, remaining, joint_credit, net, refund = (
            ("99", "40", "396", "59", "337", "263") if credit else ("68", "0", "456", "68", "388", "212")
        )
        expected[1].update({"L9": total, "L10": net, "L13": net, "L14": withholding, "L17": withholding,
                            "L19": withholding, "L23": refund, "L26": refund})
        if pay:
            interest = sys.argv[sys.argv.index("--interest") + 1] if "--interest" in sys.argv else "0"
            expected[1].update({"L20": "100", "L21": interest, "L22": str(100 + int(interest)), "L23": "", "L24": "", "L26": ""})
        second_wages = "14250" if credit else "15000"
        expected[2].update({"SchedW_A": withholding, "SchedW_B_L1_PS": "P", "SchedW_B_L1_EIN": "907000621",
                            "SchedW_B_L1_OHID": "07100421", "SchedW_B_L1_WAGE": "20000", "SchedW_B_L1_FITW": "1200",
                            "SchedW_B_L1_OHWAGE": "20000", "SchedW_B_L1_OHIT": "188" if pay else "350",
                            "SchedW_B_L2_PS": "S", "SchedW_B_L2_EIN": "907000622", "SchedW_B_L2_OHID": "07100422",
                            "SchedW_B_L2_WAGE": second_wages, "SchedW_B_L2_FITW": "800",
                            "SchedW_B_L2_OHWAGE": second_wages, "SchedW_B_L2_OHIT": "100" if pay else "250"})
        page_indices[2:2] = [6, 7]
        expected[2:2] = [{"TP_SSN1": "111223333", "SchedC_L1": gross, "SchedC_L9": first_batch, "SchedC_L10": first_batch,
                          "SchedC_L11": remaining, "SchedC_L12_JFC": "15", "SchedC_L12": joint_credit},
                         {"TP_SSN1": "111223333", "SchedC_L36": joint_credit, "SchedC_L37": net, "SchedC_L40": total}]
        statement = filled.pages[-1].extract_text().splitlines()
        for name, ein, amount in [("JORDAN A EXAMPLE", "90-7000621", "20000.00"), ("CASEY J RIVER", "90-7000622", second_wages + ".00")]:
            pos = statement.index(name)
            assert ein in statement[pos + 1] and statement[pos + 2] == amount, (name, statement[pos:pos+3])
    elif credit:
        page_indices[2:2] = [6, 7]
        expected[2:2] = [{"TP_SSN1": "111223333", "SchedC_L9": "40", "SchedC_L10": "40", "SchedC_L12": "0"},
                         {"TP_SSN1": "111223333", "SchedC_L40": "40"}]

if "--child" in sys.argv:
    statuses.update({"CHK_FILING_STATUS": "/2", "CHK_SP_RES": "/1"})
    expected[0].update({"SP_FN": "CASEY", "SP_MI": "J", "SP_LN": "RIVER", "SP_SSN": "234567888",
                        "L1": "75000", "L3": "75000", "L4_EXEMPT": "3", "L4": "6450", "L5": "68550", "L7": "68550"})
    expected[1].update({"L7a": "68550", "L8A": "1511", "L8C": "1511", "L9": "151", "L10": "1360", "L13": "1360",
                        "L14": "1700", "L17": "1700", "L19": "1700", "L23": "340", "L26": "340"})
    expected[2].update({"SchedW_A": "1700", "SchedW_B_L1_PS": "P", "SchedW_B_L1_EIN": "907000621", "SchedW_B_L1_OHID": "07100421",
                        "SchedW_B_L1_WAGE": "45000", "SchedW_B_L1_FITW": "3000", "SchedW_B_L1_OHWAGE": "45000", "SchedW_B_L1_OHIT": "1000",
                        "SchedW_B_L2_PS": "S", "SchedW_B_L2_EIN": "907000622", "SchedW_B_L2_OHID": "07100422",
                        "SchedW_B_L2_WAGE": "30000", "SchedW_B_L2_FITW": "1500", "SchedW_B_L2_OHWAGE": "30000", "SchedW_B_L2_OHIT": "700"})
    page_indices[2:2] = [6, 7, 8, 9]
    expected[2:2] = [
        {"TP_SSN1": "111223333", "SchedC_L1": "1511", "SchedC_L9": "0", "SchedC_L11": "1511", "SchedC_L12_JFC": "10", "SchedC_L12": "151"},
        {"TP_SSN1": "111223333", "SchedC_L36": "151", "SchedC_L37": "1360", "SchedC_L40": "151"},
        {"TP_SSN1": "111223333", "SchedJ_L1_DEP_SSN": "345678910", "SchedJ_L1_DEP_DOB": "04-07-2017", "SchedJ_L1_DEP_RS": "DAUGHTER",
         "SchedJ_L1_DEP_FN": "AVERY", "SchedJ_L1_DEP_MI": "Q", "SchedJ_L1_DEP_LN": "RIVER", "SchedJ_L2_DEP_SSN": ""},
        {"TP_SSN1": "111223333", "SchedJ_L8_DEP_SSN": ""},
    ]
    signature_page = filled.pages[1].extract_text()
    assert "Primary signature" in signature_page and "Spouse’s signature" in signature_page
    statement = filled.pages[-1].extract_text().splitlines()
    for name, ein, amount in [("JORDAN A EXAMPLE", "90-7000621", "45000.00"), ("CASEY J RIVER", "90-7000622", "30000.00")]:
        index = statement.index(name)
        assert ein in statement[index + 1] and statement[index + 2] == amount

if "--senior-retiree" in sys.argv:
    page_indices = [0, 1, 2, 3, 6, 7]
    expected = [
        {"TP_FN": "JORDAN", "TP_MI": "A", "TP_LN": "EXAMPLE", "TP_SSN": "111223333",
         "ADDRESS1": "456 MAIN ST", "CITY": "AMANDA", "STATE": "OH", "ZIP": "43102",
         "COUNTY": "FAIR", "SD_NUM": "2301", "L1": "40600", "L2A": "", "L2B": "9600",
         "L3": "31000", "L4_EXEMPT": "1", "L4": "2400", "L5": "28600", "L7": "28600"},
        {"TP_SSN1": "111223333", "L7a": "28600", "L8A": "412", "L8C": "412", "L9": "270",
         "L10": "142", "L11": "0", "L14": "0", "L15": "0", "L17": "0", "L18": "", "L19": "0",
         "L20": "142", "L21": "6", "L22": "148", "L26": "", "PHONE_NUM": "7405550174", "SIGN_DATE": ""},
        {"TP_SSN1": "111223333", "SchedA_L12": "0", "SchedA_L16": "9600"},
        {"TP_SSN1": "111223333", "SchedA_L44": "", "SchedA_L47": "9600"},
        {"TP_SSN1": "111223333", "SchedC_L1": "412", "SchedC_L2": "200", "SchedC_L4": "50",
         "SchedC_L9": "20", "SchedC_L10": "270", "SchedC_L11": "142"},
        {"TP_SSN1": "111223333", "SchedC_L36": "0", "SchedC_L37": "142", "SchedC_L40": "270"},
    ]
    assert "Primary signature" in filled.pages[1].extract_text()

medicare_worksheet = "--medicare-worksheet" in sys.argv
if medicare_worksheet:
    expected[0].update({"L2B": "10555", "L3": "30045", "L5": "27645", "L7": "27645"})
    expected[1].update({"L7a": "27645", "L8A": "386", "L8C": "386", "L10": "116",
                        "L20": "116", "L21": "5", "L22": "121"})
    expected[3].update({"SchedA_L44": "955", "SchedA_L47": "10555"})
    expected[4].update({"SchedC_L1": "386", "SchedC_L11": "116"})
    expected[5].update({"SchedC_L37": "116"})
    worksheet = filled.pages[-1]
    original = PdfReader(sys.argv[sys.argv.index("--medicare-worksheet") + 1], strict=True).pages[0]
    assert worksheet.mediabox == original.mediabox
    assert not worksheet.get("/Annots") and original.extract_text().strip().endswith("2025 Ohio Schedule of Adjustments Worksheets 41")
    assert "Unreimbursed Medical Care Expenses Worksheet" in worksheet.extract_text()
    # Read the answer rules from strokes in the exact official original. Read
    # each added value from the matching physical row of the printed page.
    rules = []
    operations = original.get_contents().operations
    for offset, (args, operator) in enumerate(operations):
        if operator != b"cm" or abs(float(args[4]) - 474.4512) >= 0.01:
            continue
        following = operations[offset + 1:offset + 4]
        if [item[1] for item in following] == [b"m", b"l", b"S"] and abs(float(following[1][0][0]) - 97.2) < 0.01:
            rules.append(float(args[5]))
    assert len(rules) == 9
    values = {}
    def record_value(text, cm, tm, *_):
        if 474.45 < cm[4] + tm[4] < 571.66 and text.strip().isdigit():
            for rule in rules:
                if 0 < cm[5] + tm[5] - rule < 8:
                    assert rule not in values
                    values[rule] = text.strip()
    worksheet.extract_text(visitor_text=record_value)
    assert [values[rule] for rule in sorted(rules, reverse=True)] == [
        "0", "0", "4000", "0", "4000", "40600", "3045", "955", "955",
    ]

assert len(filled.pages) == len(page_indices) + int("--working" in sys.argv) + int(medicare_worksheet)
for page, original, wanted in zip(filled.pages, [blank.pages[i] for i in page_indices], expected):
    assert not page.get("/Annots") and "FOR REVIEW ONLY" not in page.extract_text()
    fields = {}
    selected_statuses = {}
    for annotation in original["/Annots"]:
        widget = annotation.get_object()
        field = widget["/Parent"] if "/Parent" in widget else widget
        state = statuses.get(field.get("/T"))
        if state and state in widget["/AP"]["/N"]:
            x1, y1, x2, y2 = widget["/Rect"]
            selected_statuses[(min(x1, x2), min(y1, y2))] = widget["/AP"]["/N"][state].get_data()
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
                    assert form.get_data() == appearance, "Expected original residency or filing selected mark"
                    del selected_statuses[corner]
            for name, (left, bottom, right, top) in fields.items():
                if abs(location[0] - left) < 0.2 and abs(location[1] - bottom) < 0.2:
                    assert name not in printed, name
                    # Only the new field appearance contributes text to this cell.
                    printed[name] = "".join(page.extract_xform_text(form).split())
    assert not selected_statuses, "Missing original residency or filing status widget"
    for key, value in wanted.items():
        assert printed.get(key, "") == value.replace(" ", ""), (key, printed.get(key, "missing"), value)
