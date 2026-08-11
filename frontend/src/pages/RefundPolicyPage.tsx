import {
  RefreshCcw,
  ShieldCheck,
  FileText,
  AlertCircle,
} from "lucide-react";

import Navbar from "../components/Navbar";
import Footer from "../components/Footer";

export default function RefundPolicyPage() {
  return (
    <div className="w-full bg-[#071225] text-white">
      <Navbar />

      <section className="mx-auto max-w-[1600px] px-6 pb-16 pt-8 lg:px-8">
        {/* HERO */}
        <div className="rounded-[32px] border border-[#22365C] bg-[#0B1730] px-8 py-12 lg:px-14">
          <div className="grid gap-10 lg:grid-cols-[1fr_0.45fr] lg:items-center">
            <div>
              <div className="mb-5 inline-flex items-center gap-3 rounded-full border border-[#22365C] bg-[#101D38] px-5 py-3">
                <FileText size={22} className="text-[#7CA4FF]" />
                <span className="text-[15px] font-semibold tracking-wide text-[#A9B8D6]">
                  Legal Information
                </span>
              </div>

              <h1 className="text-[52px] font-bold leading-[0.98] tracking-normal text-white lg:text-[64px]">
                Refund&nbsp;
                <span className="text-[#155EEF]">
                  Policy
                </span>
              </h1>

              <p className="mt-5 max-w-[680px] text-[20px] leading-[32px] text-[#A9B8D6]">
                Please review the WeGoExchange Refund Policy. By using our
                crypto exchange interface and trusted provider routes, you
                acknowledge and accept the terms of refunds, reversals, or
                compensation in accordance with these guidelines.
              </p>

              <p className="mt-4 text-[16px] font-semibold text-[#7CA4FF]">
                Last updated: January 2026
              </p>
            </div>

            <div className="rounded-[28px] border-2 border-dashed border-[#2B4678] bg-[#08162D] px-8 py-12 text-center">
              <div className="mx-auto flex items-center justify-center">
                <RefreshCcw size={90} className="text-[#7CA4FF]" />
              </div>

              <h3 className="mt-8 text-[24px] font-semibold leading-tight text-white">
                Transparent Refund
                <br />
                Policy
              </h3>

              <p className="mt-6 text-[18px] text-[#A9B8D6]">
                WeGoExchange prioritizes fairness, speed, and user protection
                for eligible cases.
              </p>
            </div>
          </div>
        </div>

        {/* REFUND CONTENT */}
        <div className="mt-8 grid gap-8 lg:grid-cols-[0.35fr_1fr]">
          {/* SIDE CARD */}
          <aside className="h-fit rounded-[28px] border border-[#22365C] bg-[#0B1730] p-6">
            <h2 className="text-[22px] font-bold text-white">
              Quick Overview
            </h2>

            <div className="mt-5 flex flex-col gap-4">
              <SummaryItem
                icon={<ShieldCheck size={24} className="text-[#7CA4FF]" />}
                text="Eligible refunds are processed promptly."
              />

              <SummaryItem
                icon={<AlertCircle size={24} className="text-[#7CA4FF]" />}
                text="Certain crypto transactions are irreversible."
              />

              <SummaryItem
                icon={<RefreshCcw size={24} className="text-[#7CA4FF]" />}
                text="Refund requests must comply with transaction policies."
              />
            </div>
          </aside>

          {/* MAIN TERMS */}
          <main className="rounded-[28px] border border-[#22365C] bg-[#0B1730] p-6 lg:p-10">
            <TermsSection title="1. General Policy">
              Due to the nature of cryptocurrency transactions, most swaps
              processed through WeGoExchange provider routes are irreversible.
              Refunds are only provided in specific circumstances outlined
              below.
            </TermsSection>

            <TermsSection title="2. Eligible Refunds">
              Refunds may be considered if there is a proven technical error on
              WeGoExchange or the selected provider route, such as:
              <ul className="mt-2 ml-5 list-disc text-[16px] text-[#A9B8D6]">
                <li>Incorrect transaction amount caused by system error</li>
                <li>Duplicate processing of the same transaction</li>
                <li>Failed transactions due to internal platform or provider-route issues</li>
              </ul>
            </TermsSection>

            <TermsSection title="3. Ineligible Transactions">
              Refunds cannot be issued for:
              <ul className="mt-2 ml-5 list-disc text-[16px] text-[#A9B8D6]">
                <li>User mistakes such as sending funds to the wrong wallet</li>
                <li>Transactions that are successfully confirmed on the blockchain</li>
                <li>Market price fluctuations or expected value losses</li>
                <li>Delays caused by third-party networks or liquidity providers</li>
              </ul>
            </TermsSection>

            <TermsSection title="4. Requesting a Refund">
              To request a refund, contact our support team within 48 hours of
              the transaction. Provide:
              <ul className="mt-2 ml-5 list-disc text-[16px] text-[#A9B8D6]">
                <li>Transaction ID / Hash</li>
                <li>Date and time of the transaction</li>
                <li>Details of the issue encountered</li>
              </ul>
            </TermsSection>

            <TermsSection title="5. Processing Time">
              Eligible refund requests are typically reviewed within 2–5 business
              days. Approved refunds will be processed to the original wallet
              used in the transaction.
            </TermsSection>

            <TermsSection title="6. Limitation of Liability">
              WeGoExchange is not responsible for losses resulting from network
              congestion, blockchain errors, incorrect wallet addresses, or
              third-party provider failures. Refunds are provided only when the
              cause is directly attributable to WeGoExchange or eligible
              provider-route errors.
            </TermsSection>

            <TermsSection title="7. Changes to Refund Policy">
              This Refund Policy may be updated periodically. Updated policies
              will be posted on this page with the revised “Last updated” date.
              Continued use of the platform indicates acceptance of updated
              terms.
            </TermsSection>

            <TermsSection title="8. Contact Us">
              For questions or issues regarding refunds, contact our support
              team through the available channels on the platform.
            </TermsSection>
          </main>
        </div>

        {/* FEATURES BAR */}
        <div className="mt-8 rounded-[20px] border border-[#22365C] bg-[#0B1730] p-4">
          <div className="grid grid-cols-1 overflow-hidden lg:grid-cols-3">
            <BottomFeature
              icon={<ShieldCheck size={40} className="text-[#7CA4FF]" />}
              title="Secure Refunds"
              text="Eligible transactions processed safely and promptly."
            />

            <BottomFeature
              icon={<RefreshCcw size={40} className="text-[#7CA4FF]" />}
              title="Transparency"
              text="Clear rules about which swaps can be refunded."
            />

            <BottomFeature
              icon={<FileText size={40} className="text-[#7CA4FF]" />}
              title="Clear Policies"
              text="Guidelines written to protect users and platform integrity."
            />
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}

/* -------------------------------- */

function TermsSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-b border-[#22365C] py-7 first:pt-0 last:border-b-0 last:pb-0">
      <h2 className="text-[24px] font-bold tracking-wide text-white">
        {title}
      </h2>

      <div className="mt-3 text-[17px] leading-[30px] text-[#A9B8D6]">
        {children}
      </div>
    </section>
  );
}

/* -------------------------------- */

function SummaryItem({
  icon,
  text,
}: {
  icon: React.ReactNode;
  text: string;
}) {
  return (
    <div className="flex items-start gap-4 rounded-[18px] border border-[#22365C] bg-[#101D38] p-4">
      <div className="mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#2B4678] bg-[#0B1730]">
        {icon}
      </div>

      <p className="text-[16px] font-semibold leading-[24px] text-[#A9B8D6]">
        {text}
      </p>
    </div>
  );
}

/* -------------------------------- */

function BottomFeature({
  icon,
  title,
  text,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div className="flex items-center gap-5 border-b border-[#22365C] px-8 py-5 last:border-b-0 lg:border-b-0 lg:border-r last:lg:border-r-0">
      <div className="flex h-20 w-20 items-center justify-center rounded-full border border-[#2B4678] bg-[#101D38]">
        {icon}
      </div>

      <div>
        <h3 className="text-[20px] font-bold tracking-wide text-white">
          {title}
        </h3>

        <p className="mt-1 max-w-[240px] text-[16px] text-[#A9B8D6]">
          {text}
        </p>
      </div>
    </div>
  );
}
