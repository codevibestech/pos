import { Button } from "../components/Button.tsx";
import { WorkspaceTable } from "../components/WorkspaceTable.tsx";
import { WorkspaceTitle } from "../components/WorkspaceHeader.tsx";
import { useState, type ReactNode } from "react";
import {
  ArrowRight,
  BarChart3,
  Check,
  FileText,
  IndianRupee,
  Menu,
  Package,
  Printer,
  ScanBarcode,
  Shield,
  Store,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import type { UserProfile } from "../types.ts";
import { Link } from "react-router-dom";

const navLinks = [
  { label: "Features", href: "#features" },
  { label: "Billing", href: "#billing" },
  { label: "Pricing", href: "#pricing" },
  { label: "Support", href: "#support" },
];

const features = [
  {
    icon: WifiOff,
    title: "Bills even when the net drops",
    body: "Every invoice saves to the device first and syncs on its own the moment you are back online. Your counter never stops.",
  },
  {
    icon: FileText,
    title: "GST invoicing, done right",
    body: "Automatic CGST + SGST split for intra-state and IGST for inter-state. Inclusive or exclusive pricing, both to the paisa.",
  },
  {
    icon: ScanBarcode,
    title: "Scan and go",
    body: "Plug in any USB barcode scanner. Items land on the bill instantly — no field to click into, no setup screen.",
  },
  {
    icon: Package,
    title: "Live inventory",
    body: "Stock moves the second a bill is saved. Low-stock alerts, batch rates, and purchase price tracking built in.",
  },
  {
    icon: Users,
    title: "Staff with limits",
    body: "Salesman, store manager, accountant, admin. Margins and purchase prices stay hidden from whoever should not see them.",
  },
  {
    icon: BarChart3,
    title: "Reports that file themselves",
    body: "GSTR-ready summaries, daily sales, party ledgers and outstanding balances — exportable whenever your CA asks.",
  },
];

const stats = [
  { value: "12,000+", label: "shops billing daily" },
  { value: "₹840 Cr", label: "invoiced last year" },
  { value: "0s", label: "downtime when offline" },
  { value: "4.8/5", label: "average store rating" },
];

const billItems = [
  { name: "Parle-G 250g", qty: 12, rate: 25, amount: "300" },
  { name: "Tata Salt 1kg", qty: 4, rate: 28, amount: "112" },
  { name: "Amul Butter 500g", qty: 2, rate: 285, amount: "570" },
];

function InvoicePreview() {
  // Static marketing illustration, not an invoice calculation.
  const subtotal = "982";
  const tax = "88.38";

  return (
    <div className="rounded-2xl border border-border bg-white p-5 shadow-xl shadow-ink/5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-dashed border-border pb-4">
        <div>
          <p className="text-sm font-semibold text-ink">Tax Invoice</p>
          <p className="mt-0.5 text-xs text-ink-muted">INV-2026-0418 · Sharma Kirana Store</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-bg px-2.5 py-1 text-[11px] font-medium text-warning-text ring-1 ring-warning-border">
          <WifiOff className="size-3" />
          Saved offline
        </span>
      </div>

      <WorkspaceTable
        embedded
        tableClassName="mt-4 w-full text-sm"
        bodyClassName="divide-y divide-border"
        header={<tr className="text-left text-[11px] tracking-wide text-ink-faint uppercase">
          <th className="pb-2 font-medium">Item</th>
          <th className="pb-2 text-right font-medium">Qty</th>
          <th className="pb-2 text-right font-medium">Rate</th>
          <th className="pb-2 text-right font-medium">Amount</th>
        </tr>}
      >
        {billItems.map((item) => (
          <tr key={item.name}>
            <td className="py-2.5 pr-2 text-ink-body">{item.name}</td>
            <td className="py-2.5 text-right tabular-nums text-ink-muted">{item.qty}</td>
            <td className="py-2.5 text-right tabular-nums text-ink-muted">{item.rate}</td>
            <td className="py-2.5 text-right font-medium tabular-nums text-ink">{item.amount}</td>
          </tr>
        ))}
      </WorkspaceTable>

      <dl className="mt-4 space-y-1.5 border-t border-dashed border-border pt-4 text-sm">
        <div className="flex justify-between text-ink-muted">
          <dt>Taxable value</dt>
          <dd className="tabular-nums">₹{subtotal}</dd>
        </div>
        <div className="flex justify-between text-ink-muted">
          <dt>CGST @ 9%</dt>
          <dd className="tabular-nums">₹{tax}</dd>
        </div>
        <div className="flex justify-between text-ink-muted">
          <dt>SGST @ 9%</dt>
          <dd className="tabular-nums">₹{tax}</dd>
        </div>
        <div className="flex items-center justify-between border-t border-border pt-3 font-display text-base font-bold text-ink">
          <dt>Grand total</dt>
          <dd className="tabular-nums">₹{"1,158.76"}</dd>
        </div>
      </dl>

      <Button
        type="button"
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-sm font-medium text-white transition hover:bg-ink/90"
      >
        <Printer className="size-4" />
        Print 80mm
      </Button>
    </div>
  );
}

export default function LandingView({
  brand: BRAND,
  currentUser,
  renderLogin,
  initiallyShowLogin = false,
}: {
  brand: string;
  currentUser: UserProfile | null;
  initiallyShowLogin?: boolean;
  renderLogin: (props: { open: boolean; onClose: () => void }) => ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(initiallyShowLogin);

  return (
    <div
      className="min-h-screen bg-white text-ink-body"
      onClick={(event) => {
        const anchor =
          event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
        const id = anchor?.getAttribute("href")?.slice(1);
        if (id !== undefined) {
          event.preventDefault();
          document.getElementById(id || "top")?.scrollIntoView({ behavior: "smooth" });
        }
      }}
    >
      <header className="sticky top-0 z-50 border-b border-border bg-white/80 backdrop-blur">
        <nav className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <a href="#top" className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-primary text-white">
              <Store className="size-5" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-ink">{BRAND}</span>
          </a>

          <ul className="hidden items-center gap-8 text-sm lg:flex">
            {navLinks.map((link) => (
              <li key={link.href}>
                <a href={link.href} className="transition hover:text-ink">
                  {link.label}
                </a>
              </li>
            ))}
          </ul>

          <div className="hidden items-center gap-3 lg:flex">
            {currentUser ? (
              <span className="rounded-xl bg-primary-tint px-3 py-2 text-sm font-semibold text-primary-deep">
                {currentUser.phone}
              </span>
            ) : (
              <>
                <Button
                  type="button"
                  onClick={() => setLoginOpen(true)}
                  className="rounded-xl cursor-pointer px-3 py-2 text-sm font-medium transition hover:bg-surface hover:text-ink"
                >
                  Login
                </Button>
                <Link
                  to="/create-account"
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-hover"
                >
                  Sign up for free
                </Link>
              </>
            )}
          </div>

          <Button
            type="button"
            aria-label="Toggle menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
            className="grid size-9 place-items-center rounded-lg text-ink-body transition hover:bg-surface-sunken lg:hidden"
          >
            {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </Button>
        </nav>

        {menuOpen && (
          <div className="border-t border-border bg-white px-4 py-3 lg:hidden">
            <ul className="space-y-1 text-sm">
              {navLinks.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-lg px-2 py-2 transition hover:bg-bg hover:text-ink"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
            <Button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setLoginOpen(true);
              }}
              className="mt-2 block w-full rounded-lg px-2 py-2 text-left text-sm font-medium transition hover:bg-bg hover:text-ink"
            >
              Login
            </Button>
            <Link
              to="/create-account"
              onClick={() => setMenuOpen(false)}
              className="mt-1 block w-full rounded-xl bg-primary px-4 py-2.5 text-center text-sm font-semibold text-white"
            >
              Sign up for free
            </Link>
          </div>
        )}
      </header>

      <main id="top">
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute inset-x-0 -top-40 h-80 bg-gradient-to-b from-primary-tint to-transparent blur-3xl" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pt-16 pb-20 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:pt-24">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full bg-primary-tint px-3 py-1 text-xs font-medium text-primary-deep ring-1 ring-primary-border">
                <WifiOff className="size-3.5" />
                Keeps billing when the internet does not
              </span>

              <WorkspaceTitle className="mt-5 font-display text-4xl font-bold tracking-tight text-balance text-ink sm:text-5xl lg:text-[3.4rem] lg:leading-[1.08]">
                Billing software that never makes a customer wait.
              </WorkspaceTitle>

              <p className="mt-5 max-w-xl text-lg leading-relaxed text-pretty">
                GST invoices, barcode billing, and live inventory for Indian retail — running fully
                on your counter machine, syncing to the cloud on its own.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <a
                  href="#start"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-primary/25 transition hover:bg-primary-hover"
                >
                  Start billing free
                  <ArrowRight className="size-4" />
                </a>
                <a
                  href="#demo"
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-border-strong px-6 py-3 text-sm font-semibold text-ink transition hover:border-border-heavy hover:bg-bg"
                >
                  Book a 15-min demo
                </a>
              </div>

              <ul className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                {["No card needed", "GSTR-ready", "58mm & 80mm printers"].map((item) => (
                  <li key={item} className="flex items-center gap-1.5">
                    <Check className="size-4 text-primary" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:pl-6">
              <InvoicePreview />
            </div>
          </div>
        </section>

        {/* Stats */}
        <section className="border-y border-border bg-bg">
          <dl className="mx-auto grid max-w-6xl grid-cols-2 gap-8 px-4 py-10 sm:px-6 lg:grid-cols-4">
            {stats.map((stat) => (
              <div key={stat.label}>
                <dt className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                  {stat.value}
                </dt>
                <dd className="mt-1 text-sm">{stat.label}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Features */}
        <section id="features" className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-24">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-primary">Everything at the counter</p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-balance text-ink sm:text-4xl">
              Built for the shop floor, not the spreadsheet.
            </h2>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="group rounded-2xl border border-border bg-white p-6 transition hover:border-primary-border hover:shadow-lg hover:shadow-ink/5"
              >
                <span className="grid size-10 place-items-center rounded-xl bg-primary-tint text-primary transition group-hover:bg-primary group-hover:text-white">
                  <Icon className="size-5" />
                </span>
                <h3 className="mt-4 font-display font-bold text-ink">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed">{body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Billing highlight */}
        <section id="billing" className="border-y border-border bg-bg">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:items-center lg:gap-16">
            <div>
              <h2 className="font-display text-3xl font-bold tracking-tight text-balance text-ink sm:text-4xl">
                Nine seconds from scan to printed bill.
              </h2>
              <p className="mt-4 text-lg leading-relaxed text-pretty">
                Scanner input is captured before it ever reaches a text box, tax is computed on the
                device, and the print layout is locked to thermal roll widths. Nothing waits on a
                server.
              </p>
              <ul className="mt-8 space-y-4">
                {[
                  { icon: IndianRupee, text: "Inclusive and exclusive GST, rounded to the paisa" },
                  { icon: Shield, text: "Role-based access so staff never see your margins" },
                  { icon: Printer, text: "Thermal print templates for 58mm and 80mm rolls" },
                ].map(({ icon: Icon, text }) => (
                  <li key={text} className="flex gap-3">
                    <Icon className="mt-0.5 size-5 shrink-0 text-primary" />
                    <span className="text-ink-body">{text}</span>
                  </li>
                ))}
              </ul>
            </div>

            <figure className="rounded-2xl border border-border bg-white p-8 shadow-sm">
              <blockquote className="text-lg leading-relaxed text-pretty text-ink-body">
                “Power cut, broadband down, festival rush — we billed 300 customers that evening and
                everything was on the server by morning. Nobody in the queue noticed a thing.”
              </blockquote>
              <figcaption className="mt-6 flex items-center gap-3 border-t border-border pt-6">
                <span className="grid size-10 place-items-center rounded-full bg-primary-tint font-semibold text-primary-deep">
                  RS
                </span>
                <span className="text-sm">
                  <span className="block font-semibold text-ink">Rakesh Sharma</span>
                  Sharma Kirana Store, Jaipur
                </span>
              </figcaption>
            </figure>
          </div>
        </section>

        {/* CTA */}
        <section id="start" className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-24">
          <div className="rounded-3xl bg-ink px-6 py-14 text-center sm:px-12">
            <h2 className="font-display text-3xl font-bold tracking-tight text-balance text-white sm:text-4xl">
              Your counter deserves better than a paper book.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-lg text-pretty text-white/70">
              Set up your shop, import your item list, and print your first GST bill in under ten
              minutes.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <a
                href="#signup"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-semibold text-ink transition hover:bg-surface-sunken"
              >
                Create free account
                <ArrowRight className="size-4" />
              </a>
              <a
                href="#support"
                className="inline-flex items-center justify-center rounded-xl border border-white/20 px-6 py-3 text-sm font-semibold text-white transition hover:bg-ink/90"
              >
                Talk to sales
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="grid size-7 place-items-center rounded-lg bg-ink text-white">
              <Store className="size-4" />
            </span>
            <span className="font-semibold text-ink">{BRAND}</span>
          </div>
          <p>© 2026 {BRAND}. Billing software for Indian retail.</p>
          <div className="flex gap-6">
            <a href="#privacy" className="transition hover:text-ink">
              Privacy
            </a>
            <a href="#terms" className="transition hover:text-ink">
              Terms
            </a>
          </div>
        </div>
      </footer>

      {renderLogin({ open: loginOpen, onClose: () => setLoginOpen(false) })}
    </div>
  );
}
