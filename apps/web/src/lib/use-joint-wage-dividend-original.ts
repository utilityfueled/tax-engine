"use client";

import { useEffect, useMemo, useState } from "react";
import { matches2026JointDividendOriginal, type JointWageDividend2026Confirmation } from "./guided-2026-joint-wage-dividend-preview";

export function useJointWageDividendOriginalReady(
  confirmation: JointWageDividend2026Confirmation | undefined, cacheWorkspaceId: string | null,
): boolean {
  const { documentId, sha256 } = confirmation?.dividendOriginal ?? {};
  const request = useMemo(() => documentId && sha256 && cacheWorkspaceId ? { cacheWorkspaceId, documentId, sha256 } : null,
    [cacheWorkspaceId, documentId, sha256]);
  const [verified, setVerified] = useState<typeof request>(null);

  useEffect(() => {
    if (!request) return;
    let current = true;
    void matches2026JointDividendOriginal(request.cacheWorkspaceId, request).then(matches => {
      if (current) setVerified(matches ? request : null);
    }, () => {
      if (current) setVerified(null);
    });
    return () => { current = false; };
  }, [request]);

  return !confirmation?.dividendOriginal || (request !== null && verified === request);
}
