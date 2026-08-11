import { Link, NavLink } from "react-router-dom";
import React from "react";

type NavbarProps = {
  variant?: "dark";
};

export default function Navbar({ variant = "dark" }: NavbarProps) {
  return (
    <header className="h-[92px] w-full border-b border-[#15233D] bg-[#071225] transition-colors duration-300">
      <div className="mx-auto grid h-full w-full max-w-[1280px] grid-cols-[auto_1fr_auto] items-center gap-6 px-5 sm:gap-10 sm:px-6 lg:px-8">
        <div className="flex items-center">
          <Link
            to="/"
            className="flex h-[68px] shrink-0 items-center rounded-[16px] px-1"
            aria-label="WeGoExchange home"
          >
            <img
              src="/images/logo-transparent.png"
              alt="WeGoExchange"
              className="h-[52px] w-auto max-w-[230px] object-contain"
            />
          </Link>
        </div>

        <nav className="hidden items-center justify-center gap-7 md:flex lg:gap-10">
          <NavItem to="/how-it-works" variant={variant}>
            How it works
          </NavItem>
          <NavItem to="/about" variant={variant}>
            About
          </NavItem>
          <NavItem to="/faq" variant={variant}>
            FAQ
          </NavItem>
          <NavItem to="/support" variant={variant}>
            Support
          </NavItem>
        </nav>

        <div className="flex items-center justify-end" />
      </div>
    </header>
  );
}

type NavItemProps = {
  to: string;
  children: React.ReactNode;
  variant?: "dark";
};

function NavItem({ to, children, variant = "dark" }: NavItemProps) {
  const isDark = variant === "dark";

  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        isDark
          ? `rounded-full px-4 py-3 text-[15px] font-extrabold leading-none transition ${
              isActive
                ? "bg-[#101D38] text-white"
                : "text-[#A9B8D6] hover:bg-[#101D38] hover:text-white"
            }`
          : "rounded-full px-4 py-3 text-[15px] font-extrabold leading-none text-[#A9B8D6]"
      }
    >
      {children}
    </NavLink>
  );
}
