import type { Metadata } from "next";
import Link from "next/link";

import { TAX_ENGINE_REPO_URL } from "@/lib/project-links";
import {
  OFFICIAL_SUPPORT_EMAIL,
  OFFICIAL_SUPPORT_MAILTO
} from "@/lib/support";
import {
  commonW2Estimate2026Description,
  coveredStockSaleEstimate2026Description,
  ordinaryW2Estimate2026Description,
  qualifiedDividendEstimate2026Description,
  studentLoanEstimate2026Description,
} from "@/lib/tax-year-support";

export const metadata: Metadata = {
  title: "Help Center",
  description:
    "Get help using Viva La Tax, experimental tax software for draft returns.",
  openGraph: {
    title: "Help Center — Viva La Tax",
    description:
      "Get help using Viva La Tax, experimental tax software for draft returns.",
  },
};

const selfHostingFirstRunUrl = `${TAX_ENGINE_REPO_URL.replace(/\/+$/, "")}/blob/main/docs/self-hosting.md#first-run`;

const faqItems = [
  {
    q: "How does Viva La Tax work?",
    a: "Upload tax documents such as W-2s and 1099s or answer the guided questions. For supported 2025 cases, the engine assembles draft federal and state returns and shows how it calculated the results. You can save 2026 facts for later review.",
  },
  {
    q: "Is this really free?",
    a: "The self-hosted software is free to use. Paid hosted plans are for software conveniences such as synced workspace shells, reminder tooling, and AI helper usage budgets, not for tax advice or licensed tax preparation.",
  },
  {
    q: "Is my data safe?",
    a: "In local mode, your return data is stored in your browser by default. In hosted mode, we store account, billing, reminder, and privacy-safe workspace metadata, but not raw tax forms in durable hosted storage. If you use optional AI helper or document-analysis features, selected data may be sent transiently to configured providers. We do not sell your data or use it for advertising.",
  },
  {
    q: "What tax situations do you support?",
    a: `Tax year 2025 has experimental federal and state calculations for review. Coverage varies by form, residency and facts. ${ordinaryW2Estimate2026Description} ` +
      `${commonW2Estimate2026Description} ${studentLoanEstimate2026Description} ` +
      `Eligible retirees can also see a provisional 2026 federal estimate. ${qualifiedDividendEstimate2026Description} ${coveredStockSaleEstimate2026Description} ` +
      "Eligible single workers with one W-2 and an original Form 1095-A for their own full-year Marketplace coverage can also review an estimate. Full return calculations and review PDFs are unavailable for 2026 while its rules and forms are under review. Filing exports are unavailable for all years.",
  },
  {
    q: "How accurate is this?",
    a: "The software is experimental. We use specs, IRS references, and more than 14,000 automated tests to improve coverage, but that is not a promise of correctness, completeness, or filing readiness. You should independently review every result before relying on it.",
  },
  {
    q: "Are state returns qualified for filing?",
    a: "No. Dedicated engines exist for CA, NY, NJ, IL, PA and OH, and other jurisdictions have generic calculations. These implementation differences are not evidence of filing qualification. State residency, conformity, local taxes, credits and official forms still need review before any state can be enabled for filing.",
  },
  {
    q: "Can I file my return electronically?",
    a: "No. Downloads are marked for review only and omit taxpayer Social Security numbers. Names, tax amounts and explicit business EINs may remain. These copies are not anonymous and cannot be filed or mailed as complete returns. Complete filing exports and electronic submission are unavailable.",
  },
  {
    q: "Do you support crypto and digital assets?",
    a: "Experimental imports and calculations exist for digital assets, including Form 1099-DA and exchange CSVs. Review cost basis, transaction classification and missing records carefully. These paths are not qualified for filing.",
  },
  {
    q: "What if my tax situation isn't supported?",
    a: "Detected gaps are shown for review, but the software may not identify every unsupported situation. Keep your original documents and use qualified filing software or a licensed professional to prepare a complete return.",
  },
  {
    q: "How do I self-host Viva La Tax?",
    a: <>Follow the <a href={selfHostingFirstRunUrl}>Compose first-run instructions</a> to configure <code>.env.docker</code> and start the local stack.</>,
  },
  {
    q: "I found a bug or want to contribute. Where do I go?",
    a: "Use the Issues and Pull Requests tabs in the repository you cloned this project from. We welcome community contributions.",
  },
  {
    q: "Where can I find your privacy policy and terms of service?",
    a: "Our Privacy Policy is at /privacy and our Terms of Service is at /terms. Local mode stores returns in your browser by default, optional AI features can route selected data through configured providers, we never sell your data, and the software is provided as-is under AGPL-3.0-only.",
  },
];

const supportedDocs = [
  "W-2",
  "1099-INT",
  "1099-DIV",
  "1099-B",
  "1099-NEC",
  "1099-R",
  "1099-G",
  "1099-SA",
  "1099-DA (crypto)",
  "1098-E",
  "1095-A",
  "SSA-1099",
  "Schedule K-1",
];

export default function HelpPage() {
  return (
    <div className="workspace-grid">
      <section className="hero">
        <h1>Help Center</h1>
        <p className="hero-copy">
          Everything you need to know about using Viva La Tax as experimental tax software.
        </p>
        <div className="hero-actions">
          <Link href="/support" className="utility-button">Year and scenario support</Link>
          <Link href="/" className="utility-button">
            Back to Home
          </Link>
        </div>
      </section>

      <section className="panel" style={{ gridColumn: "1 / -1" }}>
        <div className="panel-header">
          <span className="eyebrow">GETTING STARTED</span>
          <span className="window-led" aria-hidden="true" />
        </div>
        <h2 className="panel-title">Getting Started</h2>
        <div className="panel-body">
          <div className="help-steps">
            <div className="help-step">
              <span className="help-step-number">1</span>
              <div>
                <strong>Start your return</strong>
                <p>Click &quot;Start Your Tax Return&quot; on the home page. Choose your tax year and answer a few questions about your filing status, income types, and state.</p>
              </div>
            </div>
            <div className="help-step">
              <span className="help-step-number">2</span>
              <div>
                <strong>Enter your information</strong>
                <p>Upload documents or enter income, deductions, and credits manually. In supported 2025 cases, your estimate updates as you enter the required information. For 2026, you can enter and save facts, with provisional estimates available for selected cases.</p>
              </div>
            </div>
            <div className="help-step">
              <span className="help-step-number">3</span>
              <div>
                <strong>Review and download</strong>
                <p>For supported 2025 drafts, review the line-by-line calculations and download available review-only PDFs.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="panel" style={{ gridColumn: "1 / -1" }}>
        <div className="panel-header">
          <span className="eyebrow">SUPPORTED DOCUMENTS</span>
          <span className="window-led" aria-hidden="true" />
        </div>
        <h2 className="panel-title">Supported Documents</h2>
        <div className="panel-body">
          <p style={{ marginBottom: "1rem" }}>Upload or enter data from any of these document types:</p>
          <div className="help-doc-grid">
            {supportedDocs.map((doc) => (
              <span key={doc} className="help-doc-badge">{doc}</span>
            ))}
          </div>
        </div>
      </section>

      <section className="panel" style={{ gridColumn: "1 / -1" }}>
        <div className="panel-header">
          <span className="eyebrow">FREQUENTLY ASKED QUESTIONS</span>
          <span className="window-led" aria-hidden="true" />
        </div>
        <h2 className="panel-title">Frequently Asked Questions</h2>
        <div className="panel-body">
          <div className="help-faq-list">
            {faqItems.map((item, i) => (
              <details key={i} className="help-faq-item">
                <summary className="help-faq-question">{item.q}</summary>
                <p className="help-faq-answer">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="panel" style={{ gridColumn: "1 / -1" }}>
        <div className="panel-header">
          <span className="eyebrow">NEED MORE HELP?</span>
          <span className="window-led" aria-hidden="true" />
        </div>
        <h2 className="panel-title">Need More Help?</h2>
        <div className="panel-body">
          <p>
            Viva La Tax is open-source software built in public.
            If you need help with the official hosted service, email{" "}
            <a href={OFFICIAL_SUPPORT_MAILTO}>{OFFICIAL_SUPPORT_EMAIL}</a>.
            If you are running your own copy, use the support channels in the repository you cloned or contact your own deployment operator.
          </p>
          <ul style={{ marginTop: "1rem", paddingLeft: "1.5rem" }}>
            <li style={{ marginBottom: "0.5rem" }}>
              <strong>Hosted Viva La Tax:</strong> Billing, account, privacy, and general product questions go to{" "}
              <a href={OFFICIAL_SUPPORT_MAILTO}>{OFFICIAL_SUPPORT_EMAIL}</a>.
            </li>
            <li style={{ marginBottom: "0.5rem" }}>
              <strong>Self-hosted copies:</strong> See the <a href={selfHostingFirstRunUrl}>self-hosting setup</a> or contact your own deployment operator.
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
