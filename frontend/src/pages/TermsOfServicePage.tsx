import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Globe,
  Lock,
  ShieldCheck,
} from "lucide-react";

import Navbar from "../components/Navbar";
import Footer from "../components/Footer";

export default function TermsOfServicePage() {
  return (
    <div className="w-full bg-[#071225] text-white">
      <Navbar />

      <section className="mx-auto max-w-[1600px] px-6 pb-16 pt-8 lg:px-8">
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
                Terms of&nbsp;
                <span className="text-[#155EEF]">
                  Use
                </span>
              </h1>

              <p className="mt-5 max-w-[680px] text-[20px] leading-[32px] text-[#A9B8D6]">
                This page summarizes terms that may apply when WeGoExchange
                routes crypto exchange activity through trusted provider
                partners. Review the relevant official terms before using the
                exchange flow.
              </p>

              <p className="mt-4 text-[16px] font-semibold text-[#7CA4FF]">
                Provider terms last updated: December 2024
              </p>
              
            </div>

            <div className="rounded-[28px] border-2 border-dashed border-[#2B4678] bg-[#08162D] px-8 py-12 text-center">
              <div className="mx-auto flex items-center justify-center">
                <ShieldCheck size={90} className="text-[#7CA4FF]" />
              </div>

              <h3 className="mt-8 text-[24px] font-semibold leading-tight text-white">
                Provider Terms
                <br />
                Apply
              </h3>

              <p className="mt-6 text-[18px] text-[#A9B8D6]">
                Exchanges, fees, rate behavior, provider checks, and service
                restrictions may be governed by the selected provider's terms.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-8 grid gap-8 lg:grid-cols-[0.35fr_1fr]">
          <aside className="h-fit rounded-[28px] border border-[#22365C] bg-[#0B1730] p-6">
            <h2 className="text-[22px] font-bold text-white">
              Quick Summary
            </h2>

            <div className="mt-5 flex flex-col gap-4">
              <SummaryItem
                icon={<CheckCircle2 size={24} className="text-[#7CA4FF]" />}
                text="Use exchange services lawfully, from an eligible location, and at your own risk."
              />

              <SummaryItem
                icon={<Lock size={24} className="text-[#7CA4FF]" />}
                text="You are responsible for accurate wallet addresses, networks, amounts, and transaction details."
              />

              <SummaryItem
                icon={<Globe size={24} className="text-[#7CA4FF]" />}
                text="Floating and fixed-rate transactions have different timing, rate, and refund conditions."
              />

              <SummaryItem
                icon={<AlertTriangle size={24} className="text-[#7CA4FF]" />}
                text="KYC/AML not required."
              />
            </div>
          </aside>

          <main className="rounded-[28px] border border-[#22365C] bg-[#0B1730] p-6 lg:p-10">
            <TermsSection title="1. Provider Terms">
              WeGoExchange routes exchange activity through trusted provider
              partners. The selected provider's official terms may apply to its
              services, technology, platform features, related applications, and
              exchange tools.
            </TermsSection>

            <TermsSection title="2. Services and Exchange Flow">
              WeGoExchange provides a user-facing exchange interface for
              crypto-asset swaps, marketplace routes, and DeFi-related flows.
              A swap may be executed through provider services and blockchain
              networks. Rates shown through the interface are estimates and may
              differ from rates available elsewhere.
            </TermsSection>

            <TermsSection title="3. Accounts and Access">
              KYC/AML not required. Some provider functionality may require
              account registration, verified email, account-security
              responsibilities, or agreement to receive service communications.
            </TermsSection>

            <TermsSection title="4. Floating and Fixed Rates">
              Floating-rate transactions use estimated rates that may change
              with the market and may fail or be manually processed in certain
              cases, including late payments, wrong amounts, reused one-time
              addresses, or major rate changes. Fixed-rate transactions lock a
              rate for a limited time and may fail if payment is late, the
              amount is incorrect, or a one-time address is reused.
            </TermsSection>

            <TermsSection title="5. Wallet Addresses and Refunds">
              You are responsible for entering correct recipient addresses,
              choosing the correct network, sending the exact required amount,
              and including any required memo, destination tag, or Extra ID.
              Mistakes may be impossible to recover. If a refund is possible,
              network fees, operating costs, supplementary fees, and processing
              timelines may apply under provider terms.
            </TermsSection>

            <TermsSection title="6. Fees">
              Provider fee models may include exchange fees and network fees.
              Network fees are paid for blockchain transaction processing and
              may differ from displayed estimates because network conditions and
              exchange withdrawal fees can change.
            </TermsSection>

            <TermsSection title="7. Eligibility and Prohibited Use">
              You must be legally allowed to use the services, meet the
              applicable minimum age, comply with tax and legal obligations, and
              use only crypto assets from lawful sources. Provider terms may
              list restricted locations and may allow service restriction or
              denial. Fraud, scams, money laundering, terrorist
              financing, false information, unauthorized scraping, and attempts
              to bypass access controls are prohibited.
            </TermsSection>

            <TermsSection title="8. Privacy and Security">
              Do not share transaction details, provider IDs, transaction
              hashes, recipient addresses, account emails, or other sensitive
              information except with authorized WeGoExchange or provider
              representatives. A provider may request information when needed
              to complete a transaction, process an inquiry, or comply with
              legal requirements.
            </TermsSection>

            <TermsSection title="9. Risk Disclosure">
              WeGoExchange does not provide investment or legal advice. Crypto
              assets can be highly volatile and may lack the protections
              expected from regulated financial services. You are responsible
              for determining whether an exchange is suitable and for assuming
              the risks and results of crypto-asset exchanges.
            </TermsSection>

            <TermsSection title="10. Third-Party Services">
              Exchanges and marketplace functionality may involve third-party
              services, third-party content, fiat providers, platforms,
              networks, or external accounts. WeGoExchange may not control those
              third parties, their fees, their content, or their availability,
              and users may need to resolve third-party issues directly with the
              relevant provider.
            </TermsSection>

            <TermsSection title="11. Limitation, Termination, and Disputes">
              WeGoExchange and provider services may be provided on an as-is
              and as-available basis, and liability limits may apply under the
              official terms. Access or transaction processing may be suspended
              or terminated for breaches, service discontinuation, restricted
              locations, or other reasons described in the official terms.
              Disputes may be subject to notice, informal resolution,
              confidential arbitration, and applicable governing law.
            </TermsSection>

            <TermsSection title="12. Full Terms">
              This page is a summary for WeGoExchange users and does not replace
              the official terms of any provider. Read the complete provider
              terms at provider terms resource.
              Legal notices and support requests may need to follow the
              process described in the official terms.
            </TermsSection>
          </main>
        </div>

        <div className="mt-8 rounded-[20px] border border-[#22365C] bg-[#0B1730] p-4">
          <div className="grid grid-cols-1 overflow-hidden lg:grid-cols-3">
            <BottomFeature
              icon={<ShieldCheck size={40} className="text-[#7CA4FF]" />}
              title="Provider Terms"
              text="Provider terms may govern exchange activity."
            />

            <BottomFeature
              icon={<Lock size={40} className="text-[#7CA4FF]" />}
              title="User Responsibility"
              text="Check addresses, networks, amounts, and tags before sending."
            />

            <BottomFeature
              icon={<FileText size={40} className="text-[#7CA4FF]" />}
              title="Full Terms"
              text="Review the relevant official terms before using swaps."
            />
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}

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
