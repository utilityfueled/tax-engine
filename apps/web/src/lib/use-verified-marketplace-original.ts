"use client";

import { useEffect, useMemo, useState } from "react";
import { matchesMarketplaceStatement2026, type MarketplaceOriginal2026 } from "./federal-marketplace-statement-original";

export function useVerifiedMarketplaceOriginal(cache: string | null, proof: MarketplaceOriginal2026 | undefined) {
  const { documentId, sha256, identifierVerified } = proof ?? {};
  const request = useMemo(() => cache && documentId && sha256 && identifierVerified === true
    ? { cache, documentId, sha256, identifierVerified } : null, [cache, documentId, sha256, identifierVerified]);
  const [verified, setVerified] = useState<typeof request>(null);
  useEffect(() => {
    if (!request) return;
    let current = true;
    void matchesMarketplaceStatement2026(request.cache, request).then(matches => {
      if (current) setVerified(matches ? request : null);
    }, () => {
      if (current) setVerified(null);
    });
    return () => { current = false; };
  }, [request]);
  return !proof || (request !== null && verified === request);
}
