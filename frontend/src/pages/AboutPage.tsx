import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { useMemo, useState } from "react";

export default function AboutPage() {
  const [activeValue, setActiveValue] = useState(0);

  const teamImages: string[] = [
    "/team/charlotte.png",
    "/team/kevin.png",
    "/team/megan.png",
  ];

  const featureCards = [
    {
      title: "Our Mission",
      description:
        "To make trusted-partner crypto swapping simple and accessible.",
      details:
        "WeGoExchange is a unique company interface for swap routes from trusted partners like Sushi Swap, Changelly, SWFT Blockchain, etc., helping users review pairs, rates, addresses, and status without unnecessary friction.",
      icon: (
        <svg
          className="h-8 w-8"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 3l7 4v5c0 5-3.5 8-7 9-3.5-1-7-4-7-9V7l7-4z"
          />
        </svg>
      ),
    },
    {
      title: "Our Vision",
      description:
        "A cleaner gateway to established crypto exchange infrastructure.",
      details:
        "We believe users should understand how their swap is routed. WeGoExchange is our own company website, while exchange execution may be routed through trusted partners like Sushi Swap, Changelly, SWFT Blockchain, etc.",
      icon: (
        <svg
          className="h-8 w-8"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 11c1.1 0 2-.9 2-2V7a2 2 0 10-4 0v2c0 1.1.9 2 2 2zm-6 2h12v8H6v-8zm3 0v-2a3 3 0 116 0v2"
          />
        </svg>
      ),
    },
    {
      title: "Our Values",
      description:
        "Transparency, support, and user control guide the experience.",
      details:
        "We design every product decision around clear partner disclosure, accurate legal links, visible swap status, and practical support for exchange IDs and transaction hashes.",
      icon: (
        <svg
          className="h-8 w-8"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <circle cx="12" cy="12" r="9" strokeWidth={2} />
          <path strokeWidth={2} d="M3 12h18" />
          <path
            strokeWidth={2}
            d="M12 3c3 3 4 6 4 9s-1 6-4 9c-3-3-4-6-4-9s1-6 4-9z"
          />
        </svg>
      ),
    },
    {
      title: "User First",
      description:
        "We build around real swap questions and support needs.",
      details:
        "From wallet-address entry to refunds guidance, our goal is to make each provider-routed step easier to understand before users send funds.",
      icon: (
        <svg
          className="h-8 w-8"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M17 20h5v-1a4 4 0 00-5-3.87M9 20H4v-1a4 4 0 015-3.87m8-6.13a4 4 0 11-8 0 4 4 0 018 0zm6 2a3 3 0 11-6 0 3 3 0 016 0zM6 10a3 3 0 11-6 0 3 3 0 016 0z"
          />
        </svg>
      ),
    },
  ];

  const stats = [
    {
      value: "3",
      label: "Trusted Providers",
      icon: (
        <svg
          className="h-10 w-10"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M7 7h11m0 0-3-3m3 3-3 3M17 17H6m0 0 3-3m-3 3 3 3"
          />
        </svg>
      ),
    },
    {
      value: "1",
      label: "Official Domain",
      icon: (
        <svg
          className="h-10 w-10"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M16 19v-1a4 4 0 00-4-4H8a4 4 0 00-4 4v1"
          />
          <circle cx="10" cy="8" r="3" />
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M20 19v-1a3 3 0 00-2-2.82"
          />
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M16 5.13a3 3 0 010 5.75"
          />
        </svg>
      ),
    },
    {
      value: "24/7",
      label: "Support Intake",
      icon: (
        <svg
          className="h-10 w-10"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          viewBox="0 0 24 24"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18" />
          <path d="M12 3a15 15 0 010 18" />
          <path d="M12 3a15 15 0 000 18" />
        </svg>
      ),
    },
    {
      value: "Live",
      label: "Route Availability",
      icon: (
        <svg
          className="h-10 w-10"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          viewBox="0 0 24 24"
        >
          <circle cx="8" cy="8" r="3.5" />
          <circle cx="16" cy="16" r="3.5" />
          <path strokeLinecap="round" d="M10.5 10.5l3 3" />
          <path strokeLinecap="round" d="M8 6.5v3" />
          <path strokeLinecap="round" d="M16 14.5v3" />
        </svg>
      ),
    },
    {
      value: "KYC/AML",
      label: "KYC/AML not required",
      icon: (
        <svg
          className="h-10 w-10"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 3l7 4v5c0 5-3.5 8-7 9-3.5-1-7-4-7-9V7l7-4z"
          />
        </svg>
      ),
    },
  ];

  const activeValueData = useMemo(
    () => featureCards[activeValue],
    [activeValue]
  );

  const handleStartSwapping = () => {
    window.location.href = "/";
  };

  const handleDocs = () => {
    window.location.href = "/terms";
  };

  const handleTeam = () => {
    window.location.href = "/team";
  };

  const handleSupport = () => {
    window.location.href = "/support";
  };

  return (
    <div className="min-h-screen bg-[#071225] text-white">
      <Navbar />

      <main className="border-t border-[#edf1f8] px-6">
        <div className="mx-auto max-w-[1590px]">
          <section className="relative mb-8 grid items-center gap-10 lg:grid-cols-2">
            <div className="pt-4 lg:pl-[52px]">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#dbe7ff] bg-white px-5 py-2 text-[15px] font-medium text-[#2563ff]">
                <span className="h-2 w-2 rounded-full bg-[#2563ff]" />
                WeGoExchange company website
              </div>

              <h1 className="mb-4 text-[48px] font-bold leading-[1.04] tracking-[-0.05em] text-[#071133] md:text-[72px]">
                About <span className="text-[#2563ff]">WeGoExchange</span>
              </h1>

              <p className="mb-8 text-[21px] font-medium leading-[1.55] text-[#4c648f] md:text-[24px]">
                <span className="text-[#2563ff]">WeGoExchange</span> is a
                unique company for trusted-partner cryptocurrency exchange
                routes.
              </p>

              <p className="max-w-[620px] text-[17px] leading-[2] text-[#55698f] md:text-[18px]">
                WeGoExchange is our official company website for a streamlined
                crypto swap experience with trusted partners like Sushi Swap,
                Changelly, SWFT Blockchain, etc. Official domain:
                https://wego.exchange.
              </p>

              <div className="mt-8 flex flex-wrap gap-4">
                <button
                  type="button"
                  onClick={handleStartSwapping}
                  className="rounded-2xl bg-[#2563ff] px-8 py-4 text-[18px] font-medium text-white transition hover:bg-[#1f59eb]"
                >
                  <span className="flex items-center gap-3">
                    Start Swapping
                    <span className="text-[22px]">→</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleDocs}
                  className="rounded-2xl border border-[#cfe0ff] bg-white px-8 py-4 text-[18px] font-medium text-[#2563ff] transition hover:bg-[#f5f8ff]"
                >
                  Legal Docs
                </button>
              </div>
            </div>

            <div className="relative flex h-[420px] items-center justify-center overflow-hidden md:h-[520px]">
              <img
                src="/images/about_brand.png"
                alt="WeGoExchange brand illustration"
                className="w-[760px] object-contain"
              />
            </div>
          </section>

          <section className="mb-5 rounded-[26px] border border-[#edf2fb] bg-white px-[22px] py-[26px]">
            <div className="grid gap-4 lg:grid-cols-4 lg:divide-x lg:divide-[#eef3fb]">
              {featureCards.map((item, index) => {
                const isActive = activeValue === index;

                return (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => setActiveValue(index)}
                    className={`flex min-h-[170px] gap-5 rounded-[20px] px-6 py-5 text-left transition ${
                      isActive
                        ? "bg-[#f7faff]"
                        : "bg-white hover:bg-[#fbfdff]"
                    }`}
                  >
                    <div
                      className={`flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-full border ${
                        isActive
                          ? "border-[#cfe0ff] bg-[#eef4ff] text-[#2563ff]"
                          : "border-[#e7eefc] bg-[#fbfcff] text-[#2563ff]"
                      }`}
                    >
                      {item.icon}
                    </div>

                    <div>
                      <h3
                        className={`mb-2 text-[18px] font-semibold ${
                          isActive ? "text-[#2563ff]" : "text-[#11182f]"
                        }`}
                      >
                        {item.title}
                      </h3>

                      <p className="max-w-[260px] text-[15px] leading-[1.85] text-[#5d7097]">
                        {item.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="mb-5 grid gap-5 lg:grid-cols-[1fr_420px]">
            <div className="rounded-[26px] border border-[#edf2fb] bg-white p-7">
              <p className="mb-2 text-[15px] font-semibold text-[#2563ff]">
                What drives us
              </p>

              <h2 className="text-[30px] font-semibold tracking-[-0.04em] text-[#0f1735]">
                {activeValueData.title}
              </h2>

              <p className="mt-4 max-w-[850px] text-[17px] leading-[2] text-[#5d7097]">
                {activeValueData.details}
              </p>

              <div className="mt-7 h-2 overflow-hidden rounded-full bg-[#eef4ff]">
                <div
                  className="h-full rounded-full bg-[#2563ff] transition-all duration-500"
                  style={{
                    width: `${((activeValue + 1) / featureCards.length) * 100}%`,
                  }}
                />
              </div>
            </div>

            <div className="rounded-[26px] border border-[#edf2fb] bg-[#f8fbff] p-7">
              <h3 className="text-[24px] font-semibold tracking-[-0.03em] text-[#0f1735]">
                Why users choose us
              </h3>

              <div className="mt-5 space-y-4">
                {[
                  "Trusted provider partner routing",
                  "Trusted partners like Sushi Swap, Changelly, and SWFT Blockchain etc.",
                  "Clear swap flow from quote to payout",
                  "Official domain: wego.exchange",
                ].map((item) => (
                  <div key={item} className="flex items-start gap-3">
                    <div className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2563ff] text-[12px] text-white">
                      ✓
                    </div>

                    <p className="text-[15px] leading-[1.8] text-[#5c7098]">
                      {item}
                    </p>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleSupport}
                className="mt-7 w-full rounded-2xl border border-[#cfe0ff] bg-white px-8 py-4 text-[17px] font-semibold text-[#2563ff] transition hover:bg-[#f5f8ff]"
              >
                Contact Support
              </button>
            </div>
          </section>

          <section className="mb-5 rounded-[24px] border border-[#edf2fb] bg-white px-[24px] py-[22px]">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {stats.map((stat) => (
                <div
                  key={stat.label}
                  className="flex min-h-[104px] items-center gap-5 rounded-[20px] px-5 py-4 transition hover:bg-[#fbfdff]"
                >
                  <div className="flex h-[62px] w-[62px] shrink-0 items-center justify-center rounded-full border border-[#e7eefc] bg-[#f7faff] text-[#2563ff]">
                    {stat.icon}
                  </div>

                  <div>
                    <div className="text-[22px] font-bold tracking-[-0.03em] text-[#0f1735]">
                      {stat.value}
                    </div>

                    <div className="mt-1 text-[15px] text-[#5c7098]">
                      {stat.label}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="mb-[18px] grid gap-5 lg:grid-cols-2">
            <div className="rounded-[24px] border border-[#edf2fb] bg-white px-7 py-7 md:px-[36px] md:py-[28px]">
              <div className="flex flex-col gap-8 md:flex-row">
                <div className="relative flex h-[200px] w-full shrink-0 items-end justify-center overflow-hidden rounded-[24px] bg-[#f5f8ff] md:mt-4 md:w-[220px]">
                  <img
                    src="/images/about_story.png"
                    alt="WeGoExchange story"
                    className="h-full w-full object-contain"
                  />
                </div>

                <div>
                  <h3 className="mb-4 text-[24px] font-semibold text-[#11182f]">
                    Our Story
                  </h3>

                  <p className="mb-4 text-[16px] leading-[2] text-[#5d7097]">
                    WeGoExchange was built as a unique company website for
                    users who want a direct, understandable way to access
                    trusted-partner crypto exchange services.
                  </p>

                  <p className="text-[16px] leading-[2] text-[#5d7097]">
                    Today, WeGoExchange focuses on practical tools, accurate
                    partner disclosures, and support workflows that make each
                    swap easier to review before funds are sent.
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-[24px] border border-[#edf2fb] bg-white px-7 py-7 md:px-[36px] md:py-[28px]">
              <h3 className="mb-5 text-[24px] font-semibold text-[#11182f]">
                The Team
              </h3>

              <p className="max-w-[520px] text-[16px] leading-[2] text-[#5d7097]">
                A focused team of developers, product designers, and blockchain
                specialists dedicated to building a clean and reliable swapping
                experience.
              </p>

              <div className="mt-10 flex flex-col gap-8 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={handleTeam}
                  className="text-left text-[18px] font-medium text-[#2563ff] transition hover:text-[#1f59eb]"
                >
                  Meet the Team →
                </button>

                <div className="flex items-center -space-x-3">
                  {teamImages.map((image: string, index: number) => (
                    <div
                      key={image}
                      className="h-[72px] w-[72px] overflow-hidden rounded-full border-[3px] border-white bg-[#f4f6fb]"
                    >
                      <img
                        src={image}
                        alt={`WeGoExchange team member ${index + 1}`}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ))}

                  <div className="flex h-[72px] w-[72px] items-center justify-center rounded-full border-[3px] border-white bg-[#f4f6fb] text-[24px] font-medium text-[#64759a]">
                    +16
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
