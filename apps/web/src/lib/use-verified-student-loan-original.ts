"use client";

import { useEffect, useMemo, useState } from "react";
import { matchesStudentLoanOriginal2026, type StudentLoanOriginal2026 } from "./federal-student-loan-original";

export function useVerifiedStudentLoanOriginal(cache: string | null, proof: StudentLoanOriginal2026 | undefined) {
  const { documentId, sha256 } = proof ?? {};
  const request = useMemo(() => cache && documentId && sha256
    ? { cache, documentId, sha256 } : null, [cache, documentId, sha256]);
  const [verified, setVerified] = useState<typeof request>(null);

  useEffect(() => {
    if (!request) return;
    let current = true;
    void matchesStudentLoanOriginal2026(request.cache, request).then(matches => {
      if (current) setVerified(matches ? request : null);
    }, () => {
      if (current) setVerified(null);
    });
    return () => { current = false; };
  }, [request]);

  return request !== null && verified === request;
}
