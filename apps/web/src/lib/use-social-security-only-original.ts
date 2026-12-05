"use client";

import { useEffect, useMemo, useState } from "react";
import type { GuidedFlowState } from "./guided-interview-flow";
import { matchesCachedOrdinaryStatementOriginal } from "./ordinary-statement-original-bytes";

export function useSocialSecurityOnlyOriginalVerified(state: GuidedFlowState | null, cacheWorkspaceId: string | null) {
  const original = state?.sectionData["income-social-security"]?.ssaOnly2026?.original;
  const request = useMemo(() => original?.documentId && original.sha256 && cacheWorkspaceId ? { cacheWorkspaceId, ...original } : null,
    [cacheWorkspaceId, original]);
  const [verified, setVerified] = useState<typeof request>(null);

  useEffect(() => {
    if (!request) return;
    let current = true;
    void matchesCachedOrdinaryStatementOriginal(request.cacheWorkspaceId, request).then(matches => {
      if (current) setVerified(matches ? request : null);
    }, () => {
      if (current) setVerified(null);
    });
    return () => { current = false; };
  }, [request]);

  return request !== null && verified === request;
}
