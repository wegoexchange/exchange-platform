import {
  AlertCircle,
  FileText,
  Globe,
  Lock,
  ShieldCheck,
} from "lucide-react";

import Navbar from "../components/Navbar";
import Footer from "../components/Footer";

export default function PrivacyPolicyPage() {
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
                Privacy&nbsp;
                <span className="text-[#155EEF]">
                  Policy
                </span>
              </h1>

              <p className="mt-5 max-w-[680px] text-[20px] leading-[32px] text-[#A9B8D6]">
                This page summarizes how privacy works when you use
                WeGoExchange with trusted partners. For provider
                routes, review the relevant official privacy and data retention
                policy.
              </p>

              <p className="mt-4 text-[16px] font-semibold text-[#7CA4FF]">
                Provider policy last updated: March 2021
              </p>

              <a
                href="https://changelly.com/privacy-policy"
                target="_blank"
                rel="noreferrer"
                className="mt-6 inline-flex h-12 items-center rounded-[14px] bg-[#2563EB] px-5 text-[15px] font-semibold text-white transition hover:bg-[#1D4ED8]"
              >
                View provider policy
              </a>
            </div>

            <div className="rounded-[28px] border-2 border-dashed border-[#2B4678] bg-[#08162D] px-8 py-12 text-center">
              <div className="mx-auto flex items-center justify-center">
                <ShieldCheck size={90} className="text-[#7CA4FF]" />
              </div>

              <h3 className="mt-8 text-[24px] font-semibold leading-tight text-white">
                Provider Privacy
                <br />
                Terms Apply
              </h3>

              <p className="mt-6 text-[18px] text-[#A9B8D6]">
                WeGoExchange routes swap activity through trusted partner
                services, so provider privacy terms may apply to exchange
                activity.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-8 grid gap-8 lg:grid-cols-[0.35fr_1fr]">
          <aside className="h-fit rounded-[28px] border border-[#22365C] bg-[#0B1730] p-6">
            <h2 className="text-[22px] font-bold text-white">
              Quick Overview
            </h2>

            <div className="mt-5 flex flex-col gap-4">
              <SummaryItem
                icon={<Lock size={24} className="text-[#7CA4FF]" />}
                text="KYC/AML not required."
              />

              <SummaryItem
                icon={<Globe size={24} className="text-[#7CA4FF]" />}
                text="Information may be used to operate services, meet legal duties, prevent fraud, and improve security."
              />

              <SummaryItem
                icon={<ShieldCheck size={24} className="text-[#7CA4FF]" />}
                text="Personal data may be retained when required for legal, dispute, or compliance purposes."
              />

              <SummaryItem
                icon={<AlertCircle size={24} className="text-[#7CA4FF]" />}
                text="You may have rights to access, correct, delete, restrict, object to, or export personal data."
              />
            </div>
          </aside>

          <main className="rounded-[28px] border border-[#22365C] bg-[#0B1730] p-6 lg:p-10">
            <TermsSection title="1. Provider Policy">
              WeGoExchange routes exchange activity through trusted partners.
              The selected provider's privacy and data retention
              policy may explain how personal information is collected, used,
              shared, retained, and protected during exchange activity.
            </TermsSection>

            <TermsSection title="2. Information Providers May Collect">
              Depending on how you use the service, a provider may collect:
              <ul className="mt-2 ml-5 list-disc text-[16px] text-[#A9B8D6]">
                <li>Registration information such as email address and password</li>
                <li>Transaction information, including transaction history</li>
                <li>Usage data such as access time, device data, browser type, operating system, and IP address</li>
                <li>Additional information required or provided during support processes</li>
              </ul>
            </TermsSection>

            <TermsSection title="3. How Information Is Used">
              Personal information may be used to maintain and improve
              services, comply with legal obligations, protect user assets, monitor
              suspicious activity, prevent fraud, send service or security
              emails, resolve disputes, and enforce agreements.
            </TermsSection>

            <TermsSection title="4. Data Retention">
              Providers may retain information only as long as needed for the
              purposes described in its policy, including legal compliance,
              dispute resolution, and agreement enforcement. Deletion requests
              may be fulfilled where permitted by applicable law, though some
              information may need to be retained for compliance reasons.
            </TermsSection>

            <TermsSection title="5. Cookies and Analytics">
              Providers may use cookies and similar technologies to recognize
              browsers or devices, remember preferences and wallet-address
              process details, support transaction initiation, prevent fraud,
              improve security, and measure service performance. Browser cookie
              settings may affect available features.
            </TermsSection>

            <TermsSection title="6. Security and Disclosure">
              Provider privacy terms may state how personal identification
              information is handled. Information may be shared with
              contracted service providers, third parties involved in providing
              services, or disclosed when reasonably necessary for law,
              regulation, legal process, safety, fraud prevention, security, or
              protection of rights and property.
            </TermsSection>

            <TermsSection title="7. Your Rights">
              Depending on applicable law, you may have rights to access,
              correct, delete, restrict processing of, object to processing of,
              or request portability of personal information. Provider terms may
              note that some requests are limited where disclosure is
              legally restricted or where data must be retained for service or
              compliance reasons.
            </TermsSection>

            <TermsSection title="8. Children">
              Provider privacy policies may state that services are not
              intended to solicit or collect personal information from children
              or users below the legal age in their country.
            </TermsSection>

            <TermsSection title="9. Changes and Contact">
              Provider privacy policies may be amended over time, and users
              should review the relevant policy periodically. For privacy
              questions, review the full provider policy at rovider privacy resource.
            </TermsSection>
          </main>
        </div>

        <div className="mt-8 rounded-[20px] border border-[#22365C] bg-[#0B1730] p-4">
          <div className="grid grid-cols-1 overflow-hidden lg:grid-cols-3">
            <BottomFeature
              icon={<ShieldCheck size={40} className="text-[#7CA4FF]" />}
              title="Provider Terms"
              text="Provider privacy terms may apply to exchange activity."
            />

            <BottomFeature
              icon={<Lock size={40} className="text-[#7CA4FF]" />}
              title="User Rights"
              text="Access, deletion, objection, and portability rights may apply."
            />

            <BottomFeature
              icon={<Globe size={40} className="text-[#7CA4FF]" />}
              title="Full Policy"
              text="Review the relevant official policy for complete details."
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
