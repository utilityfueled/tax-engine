/** Frozen from the approved evaluator inputs at 1ffbdb918. Preserve order and values. */
export const legacyProviderEvalCatalogData = {
  profiles: [
    {"id": "luna-high", "provider": "openai", "model": "gpt-6-luna", "effort": "high", "qualification": "candidate", "role": "candidate"},
    {"id": "sol-low", "provider": "openai", "model": "gpt-6.1-sol", "effort": "low", "qualification": "candidate", "role": "candidate"},
    {"id": "sol-high", "provider": "openai", "model": "gpt-6.1-sol", "effort": "high", "qualification": "candidate", "role": "candidate"},
    {"id": "gemini-flash-high", "provider": "google", "model": "gemini-3.8-flash", "effort": "high", "qualification": "candidate", "role": "candidate"},
    {"id": "baseline-gpt-5-mini", "provider": "openai", "model": "gpt-5-mini", "effort": "minimal", "role": "baseline"},
    {"id": "baseline-gemini-3-flash-preview", "provider": "google", "model": "gemini-3-flash-preview", "effort": "high", "role": "baseline"},
  ],
  prices: [
    {"model": "gpt-5.2", "provider": "openai", "effectiveFrom": "2026-10-24", "retrievedAt": "2026-10-25", "source": "https://developers.openai.com/api/docs/pricing", "input": "1.75", "output": "14", "cachedInput": "0.175", "regionalUplift": "1"},
    {"model": "gemini-3-flash-preview", "provider": "google", "effectiveFrom": "2026-10-24", "retrievedAt": "2026-10-25", "source": "https://ai.google.dev/gemini-api/docs/pricing", "input": "0.50", "output": "3", "cachedInput": "0.05", "storagePerMillionTokenHours": "1", "regionalUplift": "1"},
    {"model": "gpt-6-luna", "provider": "openai", "effectiveFrom": "2026-10-24", "retrievedAt": "2026-10-25", "source": "https://developers.openai.com/api/docs/pricing", "input": "0.10", "output": "0.50", "cachedInput": "0.01", "cacheWrite30m": "0.125", "cacheWrite12h": "0.25", "longContextThreshold": 272000, "regionalUplift": "1.10"},
    {"model": "gpt-6.1-sol", "provider": "openai", "effectiveFrom": "2026-10-24", "retrievedAt": "2026-10-25", "source": "https://developers.openai.com/api/docs/pricing", "input": "2", "output": "10", "cachedInput": "0.10", "cacheWrite30m": "2.50", "cacheWrite12h": "5", "longContextThreshold": 272000, "regionalUplift": "1.10"},
    {"model": "gemini-3.8-flash", "provider": "google", "effectiveFrom": "2026-10-24", "retrievedAt": "2026-10-25", "source": "https://ai.google.dev/gemini-api/docs/pricing", "input": "0.75", "output": "3.75", "cachedInput": "0.075", "storagePerMillionTokenHours": "0.50", "regionalUplift": "1"},
    {"model": "gemini-3.8-flash", "provider": "google", "effectiveFrom": "2027-01-01", "retrievedAt": "2026-10-25", "source": "https://ai.google.dev/gemini-api/docs/pricing", "input": "1.50", "output": "7.50", "cachedInput": "0.15", "storagePerMillionTokenHours": "1", "regionalUplift": "1"},
    {"model": "gpt-5-mini", "provider": "openai", "effectiveFrom": "2026-10-24", "retrievedAt": "2026-10-25", "source": "https://developers.openai.com/api/docs/pricing", "input": "0.25", "output": "2", "cachedInput": "0.025", "regionalUplift": "1"},
  ],
  publicProviderFacts: [
    {"model": "gpt-6-luna", "provider": "openai", "modelSource": "https://developers.openai.com/api/docs/models/gpt-6-luna", "effortSource": "https://developers.openai.com/api/docs/models/gpt-6-luna", "lifecycleSource": "https://developers.openai.com/api/docs/deprecations", "endpoint": "responses", "configuredEfforts": ["high"], "releaseChannel": "stable", "shutdownDate": null, "retrievedAt": "2026-10-25", "structuredOutputsDocumented": true, "accountAvailability": "unverified"},
    {"model": "gpt-6.1-sol", "provider": "openai", "modelSource": "https://developers.openai.com/api/docs/models/gpt-6.1-sol", "effortSource": "https://developers.openai.com/api/docs/models/gpt-6.1-sol", "lifecycleSource": "https://developers.openai.com/api/docs/deprecations", "endpoint": "responses", "configuredEfforts": ["low", "high"], "releaseChannel": "stable", "shutdownDate": null, "retrievedAt": "2026-10-25", "structuredOutputsDocumented": true, "accountAvailability": "unverified"},
    {"model": "gpt-5-mini", "provider": "openai", "modelSource": "https://developers.openai.com/api/docs/models/gpt-5-mini", "effortSource": "https://developers.openai.com/api/docs/changelog", "lifecycleSource": "https://developers.openai.com/api/docs/deprecations", "endpoint": "responses", "configuredEfforts": ["minimal"], "releaseChannel": "stable", "shutdownDate": "2026-12-11", "retrievedAt": "2026-10-25", "structuredOutputsDocumented": true, "accountAvailability": "unverified"},
    {"model": "gemini-3.8-flash", "provider": "google", "modelSource": "https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash", "effortSource": "https://ai.google.dev/gemini-api/docs/thinking", "lifecycleSource": "https://ai.google.dev/gemini-api/docs/deprecations", "endpoint": "generateContent", "configuredEfforts": ["high"], "releaseChannel": "stable", "shutdownDate": null, "retrievedAt": "2026-10-25", "structuredOutputsDocumented": true, "accountAvailability": "unverified"},
    {"model": "gemini-3-flash-preview", "provider": "google", "modelSource": "https://ai.google.dev/gemini-api/docs/models/gemini-3-flash-preview", "effortSource": "https://ai.google.dev/gemini-api/docs/thinking", "lifecycleSource": "https://ai.google.dev/gemini-api/docs/deprecations", "endpoint": "generateContent", "configuredEfforts": ["high"], "releaseChannel": "preview", "shutdownDate": null, "retrievedAt": "2026-10-25", "structuredOutputsDocumented": true, "accountAvailability": "unverified"},
  ],
  modelIdentities: {
    "gpt-6-luna": ["gpt-6-luna"],
    "gpt-6.1-sol": ["gpt-6.1-sol"],
    "gpt-5-mini": ["gpt-5-mini", "gpt-5-mini-2025-08-07"],
    "gemini-3.8-flash": ["gemini-3.8-flash"],
    "gemini-3-flash-preview": ["gemini-3-flash-preview"],
  },
} as const;
