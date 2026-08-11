import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { useMemo, useState } from "react";
import { createSupportMessage } from "../api/client";
import {
  ChevronRight,
  ChevronDown,
  Headphones,
  Shield,
  ArrowRightLeft,
  DollarSign,
  Percent,
  Package,
  Send,
  Lock,
  BadgeCheck,
  ExternalLink,
  MessageCircle,
  CheckCircle2,
  AlertCircle,
  Copy,
} from "lucide-react";

type Topic = {
  title: string;
  description: string;
  icon: React.ElementType;
  quickHelp: string[];
};

export default function SupportPage() {
  const topics: Topic[] = [
    {
      title: "Account & Wallet",
      description: "Wallet connection, balances, and account issues",
      icon: Shield,
      quickHelp: [
        "Check that your wallet supports the selected asset and network.",
        "Confirm you entered the correct receiving address.",
        "Never share your seed phrase, private key, or wallet password.",
      ],
    },
    {
      title: "Swapping Issues",
      description: "Provider-routed transaction problems and swap failures",
      icon: ArrowRightLeft,
      quickHelp: [
        "Make sure you sent the exact deposit amount shown on the swap page.",
        "Confirm that your transaction has enough blockchain confirmations.",
        "Save your exchange ID and transaction hash before contacting support.",
      ],
    },
    {
      title: "Transactions",
      description: "Tx status, confirmations, and blockchain issues",
      icon: DollarSign,
      quickHelp: [
        "Pending transactions usually depend on blockchain congestion.",
        "Use the transaction hash to check status on the correct block explorer.",
        "If confirmed but not processed, send us your exchange ID and hash.",
      ],
    },
    {
      title: "Fees & Rates",
      description: "Network fees, exchange rates, and pricing",
      icon: Percent,
      quickHelp: [
        "Network fees are paid to blockchain validators or miners.",
        "Floating-rate swaps may change slightly before processing.",
        "Fixed-rate swaps require the deposit to arrive within the rate window.",
      ],
    },
    {
      title: "Supported Assets",
      description: "Provider-supported cryptocurrencies and networks",
      icon: Package,
      quickHelp: [
        "Asset availability can vary by provider liquidity, network status, and maintenance.",
        "Always match the coin, token, and network shown on the swap page.",
        "Some assets require a memo, tag, or payment ID.",
      ],
    },
  ];

  const [selectedTopic, setSelectedTopic] = useState<Topic>(topics[0]);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    topic: "",
    message: "",
  });
  const [formError, setFormError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState("");

  const selectedTopicHelp = useMemo(() => selectedTopic.quickHelp, [selectedTopic]);

  const updateField = (
    field: "name" | "email" | "topic" | "message",
    value: string
  ) => {
    setSubmitted(false);
    setFormError("");
    setFormData((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const handleTopicSelect = (topic: Topic) => {
    setSelectedTopic(topic);
    setFormData((current) => ({
      ...current,
      topic: topic.title,
      message:
        current.message ||
        `Hi WeGoExchange Support,\n\nI need help with ${topic.title.toLowerCase()}.\n\nExchange ID:\nTransaction hash:\nReceiving address:\n\nIssue details:`,
    }));
    setSubmitted(false);
    setFormError("");
  };

  const handleSubmit = async () => {
    if (!formData.name.trim()) {
      setFormError("Please enter your name.");
      return;
    }

    if (!formData.email.trim() || !formData.email.includes("@")) {
      setFormError("Please enter a valid email address.");
      return;
    }

    if (!formData.topic.trim()) {
      setFormError("Please select a support topic.");
      return;
    }

    if (formData.message.trim().length < 20) {
      setFormError("Please add a few more details so our team can help faster.");
      return;
    }

    setFormError("");
    setSubmitting(true);
    try {
      await createSupportMessage({
        name: formData.name.trim(),
        email: formData.email.trim(),
        topic: formData.topic.trim(),
        message: formData.message.trim(),
      });
      setSubmitted(true);
      setFormData({ name: "", email: "", topic: "", message: "" });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Could not send your message.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSupport = () => {
    window.location.href =
      "mailto:support@wego.exchange?subject=WeGoExchange%20Support%20Request";
  };

  const handleTelegramSupport = () => {
    window.open("https://t.me/wegoexchange", "_blank", "noopener,noreferrer");
  };

  const handleXSupport = () => {
    window.open("https://x.com/wegoexchange", "_blank", "noopener,noreferrer");
  };

  const handleHelpCenter = () => {
    window.location.href = "/help";
  };

  const copyToClipboard = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);

      window.setTimeout(() => {
        setCopied("");
      }, 1600);
    } catch {
      setCopied("");
    }
  };

  return (
    <div className="min-h-screen bg-[#071225] text-white">
      <Navbar />

      <main className="mx-auto max-w-[1500px] px-6 pb-10 pt-8">
        <section className="grid grid-cols-1 gap-10 lg:grid-cols-2 lg:items-center">
          <div className="pl-2">
            <h1 className="max-w-[520px] text-[50px] font-semibold leading-[1.05] text-[#0f172a]">
              We’re Here to <span className="text-[#2563ff]">Help</span>
            </h1>

            <p className="mt-5 max-w-[470px] text-[20px] leading-[1.6] text-[#51607a]">
              We help with WeGoExchange support requests for provider-routed
              swaps, exchange IDs, wallet details, and transaction checks.
            </p>

            <div className="mt-8 grid gap-5 sm:grid-cols-2">
              <button
                type="button"
                onClick={handleEmailSupport}
                className="flex h-[104px] items-center gap-4 rounded-[20px] border border-[#e8eef8] bg-white px-6 text-left transition hover:-translate-y-0.5 hover:border-[#cfe0ff] hover:shadow-[0_16px_35px_rgba(15,23,42,0.06)]"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#eef4ff]">
                  <Headphones
                    className="h-7 w-7 text-[#2563ff]"
                    strokeWidth={2.3}
                  />
                </div>

                <div>
                  <div className="text-[24px] font-semibold leading-none text-[#0f172a]">
                    24/7
                  </div>
                  <div className="mt-2 text-[14px] text-[#64748b]">
                    Support Available
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  copyToClipboard("WeGoExchange exchange ID + transaction hash", "Support checklist")
                }
                className="flex h-[104px] items-center gap-4 rounded-[20px] border border-[#e8eef8] bg-white px-6 text-left transition hover:-translate-y-0.5 hover:border-[#cfe0ff] hover:shadow-[0_16px_35px_rgba(15,23,42,0.06)]"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#ecfff5]">
                  <BadgeCheck
                    className="h-7 w-7 text-[#11b66f]"
                    strokeWidth={2.3}
                  />
                </div>

                <div>
                  <div className="text-[24px] font-semibold leading-none text-[#0f172a]">
                    &lt; 2 min
                  </div>
                  <div className="mt-2 text-[15px] text-[#64748b]">
                    Avg. First Reply
                  </div>
                </div>
              </button>
            </div>

            {copied && (
              <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#ecfff5] px-4 py-2 text-[14px] font-medium text-[#0f9f69]">
                <CheckCircle2 className="h-4 w-4" />
                {copied} copied
              </div>
            )}
          </div>

          <div className="relative flex items-center justify-center">
            <img
              src="/images/support.png"
              alt="WeGoExchange support"
              className="w-[600px] object-contain"
            />
          </div>
        </section>

        <section className="grid grid-cols-12 gap-6">
          <div className="col-span-12 rounded-[26px] border border-[#e7edf7] bg-white p-8 lg:col-span-5">
            <h2 className="text-[24px] font-semibold tracking-[-1px] text-[#0f172a]">
              Send us a message
            </h2>

            <p className="mt-2 text-[16px] text-[#64748b]">
              Fill out the form below and we’ll get back to you as soon as possible.
            </p>

            <div className="mt-7 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <input
                  value={formData.name}
                  onChange={(event) => updateField("name", event.target.value)}
                  placeholder="Your Name"
                  className="h-[58px] rounded-[14px] border border-[#dce5f3] px-5 text-[15px] outline-none placeholder:text-[#8fa0b8] focus:border-[#2563ff]"
                />

                <input
                  value={formData.email}
                  onChange={(event) => updateField("email", event.target.value)}
                  placeholder="Your Email"
                  className="h-[58px] rounded-[14px] border border-[#dce5f3] px-5 text-[15px] outline-none placeholder:text-[#8fa0b8] focus:border-[#2563ff]"
                />
              </div>

              <div className="relative">
                <select
                  value={formData.topic}
                  onChange={(event) => {
                    const topic = topics.find((item) => item.title === event.target.value);
                    updateField("topic", event.target.value);

                    if (topic) {
                      setSelectedTopic(topic);
                    }
                  }}
                  className="h-[58px] w-full appearance-none rounded-[14px] border border-[#dce5f3] bg-white px-5 text-[15px] text-[#64748b] outline-none focus:border-[#2563ff]"
                >
                  <option value="">Select a Topic</option>
                  {topics.map((topic) => (
                    <option key={topic.title} value={topic.title}>
                      {topic.title}
                    </option>
                  ))}
                </select>

                <ChevronDown className="pointer-events-none absolute right-5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#94a3b8]" />
              </div>

              <textarea
                rows={5}
                value={formData.message}
                onChange={(event) => updateField("message", event.target.value)}
                placeholder="How can we help you?"
                className="min-h-[140px] w-full resize-none rounded-[14px] border border-[#dce5f3] p-5 text-[15px] outline-none placeholder:text-[#8fa0b8] focus:border-[#2563ff]"
              />

              {formError && (
                <div className="flex items-start gap-2 rounded-[14px] border border-[#ffd6d6] bg-[#fff7f7] px-4 py-3 text-[14px] font-medium text-[#d34242]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  {formError}
                </div>
              )}

              {submitted && (
                <div className="flex items-start gap-2 rounded-[14px] border border-[#c9f2df] bg-[#f2fff8] px-4 py-3 text-[14px] font-medium text-[#0f9f69]">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  Your message has been sent. Our support team will review it shortly.
                </div>
              )}

              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting}
                className="flex h-[58px] w-full items-center justify-center gap-3 rounded-[14px] bg-[#2563ff] text-[17px] font-semibold text-white shadow-[0_10px_25px_rgba(37,99,255,0.25)] transition hover:bg-[#1f56e5]"
              >
                {submitting ? "Sending..." : "Send Message"}
                <Send className="h-4 w-4" />
              </button>

              <div className="flex items-center justify-center gap-2 pt-1 text-[14px] text-[#64748b]">
                <Lock className="h-4 w-4" />
                Never share seed phrases, private keys, or wallet passwords.
              </div>
            </div>
          </div>

          <div className="col-span-12 rounded-[26px] border border-[#e7edf7] bg-white p-7 lg:col-span-4">
            <h2 className="text-[24px] font-semibold tracking-[-1px] text-[#0f172a]">
              Common Support Topics
            </h2>

            <div className="mt-6 space-y-3">
              {topics.map((item) => {
                const Icon = item.icon;
                const isActive = selectedTopic.title === item.title;

                return (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => handleTopicSelect(item)}
                    className={`flex w-full items-center justify-between rounded-[18px] border px-5 py-4 transition ${
                      isActive
                        ? "border-[#cfe0ff] bg-[#f7faff] shadow-[0_10px_24px_rgba(37,99,255,0.07)]"
                        : "border-[#e8eef8] hover:bg-[#fafcff]"
                    }`}
                  >
                    <div className="flex items-center gap-4 text-left">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#22365C] bg-[#101D38] text-[#7CA4FF]">
                        <Icon className="h-6 w-6" />
                      </div>

                      <div>
                        <div className="text-[17px] font-semibold text-[#0f172a]">
                          {item.title}
                        </div>
                        <div className="mt-1 text-[14px] text-[#64748b]">
                          {item.description}
                        </div>
                      </div>
                    </div>

                    <ChevronRight
                      className={`h-5 w-5 ${
                        isActive ? "text-[#2563ff]" : "text-[#94a3b8]"
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            <div className="mt-5 rounded-[20px] border border-[#e8eef8] bg-[#fafcff] p-5">
              <div className="mb-3 text-[17px] font-semibold text-[#0f172a]">
                Quick help: {selectedTopic.title}
              </div>

              <div className="space-y-3">
                {selectedTopicHelp.map((item) => (
                  <div key={item} className="flex gap-3 text-[14px] leading-6 text-[#64748b]">
                    <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-[#10b981]" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="col-span-12 space-y-6 lg:col-span-3">
            <div className="rounded-[26px] border border-[#e7edf7] bg-white p-7">
              <h2 className="text-[24px] font-semibold tracking-[-1px] text-[#0f172a]">
                Other Ways to Reach Us
              </h2>

              <div className="mt-6 space-y-6">
                <button
                  type="button"
                  onClick={handleEmailSupport}
                  className="flex w-full items-center justify-between text-left transition hover:translate-x-1"
                >
                  <div className="flex items-center gap-4">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#eef4ff]">
                      <MailBrandIcon className="h-6 w-6 text-[#2563ff]" />
                    </div>

                    <div>
                      <div className="text-[17px] font-semibold text-[#0f172a]">
                        Email Support
                      </div>
                      <div className="mt-1 text-[14px] text-[#64748b]">
                        support@wego.exchange
                      </div>
                    </div>
                  </div>

                  <ChevronRight className="h-5 w-5 text-[#94a3b8]" />
                </button>

                <button
                  type="button"
                  onClick={handleTelegramSupport}
                  className="flex w-full items-center justify-between text-left transition hover:translate-x-1"
                >
                  <div className="flex items-center gap-4">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#eef4ff]">
                      <TelegramBrandIcon className="h-6 w-6 text-[#2563ff]" />
                    </div>

                    <div>
                      <div className="text-[17px] font-semibold text-[#0f172a]">
                        Telegram Support
                      </div>
                      <div className="mt-1 text-[14px] text-[#64748b]">
                        @wegoexchange
                      </div>
                    </div>
                  </div>

                  <ChevronRight className="h-5 w-5 text-[#94a3b8]" />
                </button>

                <button
                  type="button"
                  onClick={handleXSupport}
                  className="flex w-full items-center justify-between text-left transition hover:translate-x-1"
                >
                  <div className="flex items-center gap-4">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#eef4ff]">
                      <XBrandIcon className="h-5 w-5 text-[#2563ff]" />
                    </div>

                    <div>
                      <div className="text-[17px] font-semibold text-[#0f172a]">
                        Twitter / X
                      </div>
                      <div className="mt-1 text-[14px] text-[#64748b]">
                        @wegoexchange
                      </div>
                    </div>
                  </div>

                  <ChevronRight className="h-5 w-5 text-[#94a3b8]" />
                </button>
              </div>

              <div className="mt-6 rounded-[18px] bg-[#f7faff] p-4">
                <button
                  type="button"
                  onClick={() =>
                    copyToClipboard("support@wego.exchange", "Support email")
                  }
                  className="flex w-full items-center justify-center gap-2 text-[14px] font-semibold text-[#2563ff]"
                >
                  <Copy className="h-4 w-4" />
                  Copy support email
                </button>
              </div>
            </div>

            <div className="rounded-[26px] border border-[#e7edf7] bg-white p-7">
              <div className="flex items-center gap-5">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#eef4ff]">
                  <Shield className="h-6 w-6 text-[#2563ff]" />
                </div>

                <h2 className="text-[24px] font-semibold text-[#0f172a]">
                  Support Center
                </h2>
              </div>

              <p className="mt-3 text-[15px] leading-7 text-[#64748b]">
                Browse FAQs, safety tips and troubleshooting notes for common swap issues.
              </p>

              <button
                type="button"
                onClick={handleHelpCenter}
                className="mt-6 flex h-[54px] w-full items-center justify-center gap-2 rounded-[14px] border border-[#2563ff] text-[16px] font-semibold text-[#2563ff] transition hover:bg-[#f4f8ff]"
              >
                Visit Help Center
                <ExternalLink className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>

        <section className="mt-6 rounded-[26px] border border-[#e7edf7] bg-white px-8 py-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-5">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#ecfff5]">
                <Shield className="h-8 w-8 text-[#10b981]" />
              </div>

              <div>
                <h3 className="text-[24px] font-semibold text-[#0f172a]">
                  Provider-routed swap support
                </h3>

                <p className="mt-1 text-[15px] text-[#64748b]">
                  We help review exchange IDs, hashes, addresses, and status so
                  the right provider-side context is available.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleEmailSupport}
              className="flex h-[54px] items-center justify-center gap-2 rounded-[14px] bg-[#2563ff] px-7 text-[16px] font-semibold text-white shadow-[0_10px_25px_rgba(37,99,255,0.18)] transition hover:bg-[#1f56e5]"
            >
              <MessageCircle className="h-5 w-5" />
              Start Support Request
            </button>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}

function MailBrandIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M4 6.5h16v11H4v-11z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M4.5 7l7.5 6 7.5-6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M4.5 17l5.2-5M19.5 17l-5.2-5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function TelegramBrandIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M20.6 4.2 2.9 11.03c-1.21.49-1.2 1.18-.22 1.48l4.55 1.42 1.75 5.36c.22.61.11.85.75.85.49 0 .71-.23.99-.5l2.38-2.31 4.95 3.66c.91.5 1.57.24 1.8-.84L23.1 5.12c.33-1.32-.51-1.92-2.5-.92Zm-2.85 3.46-8.46 7.63-.32 3.43-1.55-4.8 10.98-6.91c.48-.3.93-.13-.65.65Z" />
    </svg>
  );
}

function XBrandIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M13.9 10.47 21.35 2h-1.76l-6.47 7.35L7.96 2H2l7.81 11.12L2 22h1.76l6.83-7.76L16.04 22H22l-8.1-11.53Zm-2.42 2.75-.79-1.1L4.39 3.3h2.72l5.08 7.11.79 1.1 6.61 9.25h-2.72l-5.39-7.54Z" />
    </svg>
  );
}
