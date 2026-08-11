import { Routes, Route } from "react-router-dom";

import HomePage from "./pages/HomePage";
import SwapPage from "./pages/SwapPage";
import ExchangePage from "./pages/ExchangePage";
import HowItWorksPage from "./pages/HowItWorksPage";
import AboutPage from "./pages/AboutPage";
import FAQPage from "./pages/FAQPage";
import SupportPage from "./pages/SupportPage";
import TermsOfServicePage from "./pages/TermsOfServicePage";
import RefundPolicyPage from "./pages/RefundPolicyPage";
import PrivacyPolicyPage from "./pages/PrivacyPolicyPage";
import AdminPage from "./pages/AdminPage";
// import NotFoundPage from "./pages/NotFoundPage";

function App() {
  return (
    <Routes>

      {/* Homepage */}
      <Route path="/" element={<HomePage />} />

      <Route path="/swap/:fromTicker/:fromNetwork/:toTicker/:toNetwork/:amountIn/:fixedRate" element={<SwapPage />} />
      <Route path="/exchange/:id" element={<ExchangePage />} />

      {/* How It Works */}
      <Route
        path="/how-it-works"
        element={<HowItWorksPage />}
      />

      {/* About */}
      <Route path="/about" element={<AboutPage />} />

      {/* FAQ */}
      <Route path="/faq" element={<FAQPage />} />

      {/* Support */}
      <Route path="/support" element={<SupportPage />} />

      {/* TermsOfService */}
      <Route path="/terms" element={<TermsOfServicePage />} />

      {/* Refund Policy */}
      <Route path="/refund-policy" element={<RefundPolicyPage />} />

      {/* Privacy Policy */}
      <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />

      {/* Admin */}
      <Route path="/admin" element={<AdminPage />} />

      {/* 404 */}
      {/* <Route path="*" element={<NotFoundPage />} /> */}

    </Routes>
  );
}

export default App;
