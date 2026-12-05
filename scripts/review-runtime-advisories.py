"""Prepare and check advisory review records for a verified native app image."""

import argparse
import hashlib
import json
import re
import sys
from collections import Counter
from datetime import date
from pathlib import Path


def unique_keys(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("Duplicate JSON key in runtime evidence")
    return result


def read_document(path):
    data = path.read_bytes()
    return json.loads(data, object_pairs_hook=unique_keys), hashlib.sha256(data).hexdigest()


def required_text(value):
    return isinstance(value, str) and bool(value.strip())


def find_advisories(scan):
    findings = {}
    for field in ("matches", "ignoredMatches"):
        matches = scan.get(field, [] if field == "ignoredMatches" else None)
        if not isinstance(matches, list):
            raise ValueError(f"Invalid {field} in Grype report")
        for match in matches:
            vulnerability, package = match["vulnerability"], match["artifact"]
            identity = {
                "advisory": vulnerability["id"],
                "namespace": vulnerability["namespace"],
                "package": package["name"],
                "version": package["version"],
                "packageType": package["type"],
                "purl": package.get("purl") or "",
            }
            severity = vulnerability["severity"]
            if not all(required_text(value) for key, value in identity.items() if key != "purl"):
                raise ValueError("Incomplete advisory or package identity")
            if not required_text(severity):
                raise ValueError("Missing advisory severity")
            finding_id = hashlib.sha256(json.dumps(identity, sort_keys=True).encode()).hexdigest()
            existing = findings.get(finding_id)
            if existing is not None:
                if existing["severity"] != severity:
                    raise ValueError("Conflicting severity for one advisory and installed package")
                existing["matchingRecords"] += 1
                existing["scannerIgnored"] |= field == "ignoredMatches"
                continue
            findings[finding_id] = {
                **identity,
                "severity": severity,
                "scannerIgnored": field == "ignoredMatches",
                "matchingRecords": 1,
                "review": None,
            }
    return dict(sorted(findings.items()))


def prepare(binding_path, scan_path):
    binding, binding_digest = read_document(binding_path)
    scan, scan_digest = read_document(scan_path)
    image, source, platform = (binding[key] for key in ("imageId", "source", "platform"))
    if binding.get("scanVerified") is not True or binding.get("archiveImportVerified") is not True:
        raise ValueError("Use the verified native scan and archive import receipt")
    if not re.fullmatch(r"sha256:[a-f0-9]{64}", image) or not re.fullmatch(r"[a-f0-9]{40}", source):
        raise ValueError("Expected immutable image and source identities")
    if platform not in ("linux/amd64", "linux/arm64"):
        raise ValueError("Expected a native Linux release platform")
    if binding["sha256"]["container-vulnerabilities.json"] != scan_digest:
        raise ValueError("Scan bytes differ from the verified binding receipt")
    target = scan["source"]["target"]
    if (scan["descriptor"]["name"] != "grype" or scan["source"]["type"] != "image"
            or target["userInput"] != image or f'{target["os"]}/{target["architecture"]}' != platform
            or target["labels"]["org.opencontainers.image.revision"] != source):
        raise ValueError("Scan image, platform or source differs from the binding receipt")
    return {
        "version": 1,
        "source": source,
        "imageId": image,
        "platform": platform,
        "bindingSha256": binding_digest,
        "scanSha256": scan_digest,
        "findings": find_advisories(scan),
    }


def check(expected, worksheet, today):
    expected_metadata = {key: value for key, value in expected.items() if key != "findings"}
    if {key: value for key, value in worksheet.items() if key != "findings"} != expected_metadata:
        raise ValueError("Review worksheet belongs to different evidence")
    findings = worksheet["findings"]
    if findings.keys() != expected["findings"].keys():
        raise ValueError("Review worksheet omits or adds findings")
    results = Counter()
    severities = Counter()
    for finding_id, original in expected["findings"].items():
        finding = dict(findings[finding_id])
        review = finding.pop("review")
        if finding != {key: value for key, value in original.items() if key != "review"}:
            raise ValueError("Review worksheet changed source finding metadata")
        severities[finding["severity"]] += 1
        if review is None:
            results["missing"] += 1
            continue
        if not isinstance(review, dict) or not all(
            required_text(review.get(key)) for key in ("owner", "reviewedBy", "exposureEvidence", "expiresOn")
        ):
            results["incomplete"] += 1
            continue
        try:
            expiry = date.fromisoformat(review["expiresOn"])
        except ValueError:
            results["incomplete"] += 1
            continue
        if expiry.isoformat() != review["expiresOn"]:
            results["incomplete"] += 1
        elif expiry <= today:
            results["expired"] += 1
        else:
            results["current"] += 1
    complete = results["current"] == len(findings)
    critical = sum(count for severity, count in severities.items() if severity.casefold() == "critical")
    return {
        **expected_metadata,
        "checkedOn": today.isoformat(),
        "findingCount": len(findings),
        "severities": dict(sorted(severities.items())),
        "missingReviews": results["missing"],
        "incompleteReviews": results["incomplete"],
        "expiredReviews": results["expired"],
        "criticalFindings": critical,
        "reviewRecordsComplete": complete,
        "advisoryCheckPassed": complete and critical == 0,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binding", type=Path, help="verified container-source-binding.json")
    parser.add_argument("scan", type=Path, help="bound container-vulnerabilities.json")
    parser.add_argument("--check", type=Path, help="completed worksheet; omit to create one")
    args = parser.parse_args()
    try:
        expected = prepare(args.binding, args.scan)
        result = check(expected, read_document(args.check)[0], date.today()) if args.check else expected
    except (AttributeError, KeyError, OSError, TypeError, ValueError) as error:
        print(f"Invalid runtime advisory evidence: {error}", file=sys.stderr)
        return 2
    print(json.dumps(result, indent=2))
    return 0 if not args.check or result["advisoryCheckPassed"] else 1


if __name__ == "__main__":
    sys.exit(main())
