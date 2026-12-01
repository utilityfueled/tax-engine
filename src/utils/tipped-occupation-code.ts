// T.D. 10044, 26 CFR § 1.224-1(h). Code 000 is a reporting code, not a qualified occupation.
const qualifiedTippedOccupations = new Set([
  "101", "102", "103", "104", "105", "106", "107", "108", "109", "110",
  "201", "202", "203", "204", "205", "206", "207", "208", "209", "210", "211",
  "301", "302", "303", "304", "401", "402", "403", "404", "405", "406", "407", "408", "409",
  "501", "502", "503", "504", "505", "506", "507", "508", "509", "510",
  "601", "602", "603", "604", "605", "606", "607", "608", "609", "610", "611",
  "701", "702", "703", "704", "705", "706", "801", "802", "803", "804", "805", "806", "807", "808", "809", "810",
]);

export function isQualifiedTippedOccupationCode(code: string): boolean {
  return qualifiedTippedOccupations.has(code);
}

export function hasOnlyNonqualifyingTippedOccupationCode(codes: readonly string[] | undefined): boolean {
  return codes?.length === 1 && codes[0] === "000";
}

export function hasMixedTippedOccupationCodes(codes: readonly string[] | undefined): boolean {
  return codes?.includes("000") === true && codes.some(isQualifiedTippedOccupationCode);
}
