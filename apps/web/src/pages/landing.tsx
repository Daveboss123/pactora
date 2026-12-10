import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, FileText, Menu, ShieldCheck, X } from 'lucide-react';
import { BrandLogo } from '@/components/brand';
import { useDocumentTitle } from '@/components/states';
import { buttonClass } from '@/components/ui';
import { closureHeight, verifiedActionCount } from '@/lib/onyx-proof';

const nav = [
  { href: '#product', label: 'Product' },
  { href: '#how-it-works', label: 'How it works' },
  { href: '#verification', label: 'Verification' },
  { href: '/demo', label: 'Demo' },
  { href: '#faq', label: 'FAQ' }
];

export function LandingPage() {
  useDocumentTitle('Purchase records both sides can prove');
  const [search] = useSearchParams();
  const verified = search.get('verified') === 'true';
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);

  return (
    <div className="min-h-screen bg-surface">
      <a href="#main" className="sr-only-focusable fixed top-3 left-3 z-50 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white">
        Skip to content
      </a>
      <header className="public-header" onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          setOpen(false);
          menuButton.current?.focus();
        }
      }}>
        <div className="public-rail flex h-16 items-center gap-4 lg:h-[72px] lg:gap-8">
          <Link to="/" className="inline-flex min-h-11 items-center rounded-md" aria-label="Pactora home">
            <BrandLogo />
          </Link>
          <nav className="mx-auto hidden items-center lg:flex" aria-label="Sections">
            <SectionLinks />
          </nav>
          <div className="ml-auto hidden items-center gap-2 lg:flex">
            <Link to="/sign-in" className="public-nav-link">
              Sign in
            </Link>
            <Link
              to="/sign-up"
              className={buttonClass('primary', 'lg')}
            >
              Create account
            </Link>
          </div>
          <button
            ref={menuButton}
            type="button"
            className="pressable ml-auto flex size-11 items-center justify-center rounded-md text-ink-2 hover:bg-surface-2 lg:hidden"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="landing-nav"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
          </button>
        </div>
        <div id="landing-nav" hidden={!open} className="max-h-[calc(100dvh_-_4rem)] overflow-y-auto overscroll-contain border-t border-line bg-surface lg:hidden">
          <div className="public-rail py-4">
            <nav className="flex flex-col" aria-label="Sections">
              <SectionLinks onSelect={() => setOpen(false)} />
            </nav>
            <div className="mt-3 flex flex-col gap-2 border-t border-line pt-4">
              <Link to="/sign-in" className={buttonClass('secondary', 'lg')}>
                Sign in
              </Link>
              <Link to="/sign-up" className={buttonClass('primary', 'lg')}>
                Create account
              </Link>
            </div>
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="scroll-mt-20">
        {verified ? (
          <div className="border-b border-success/25 bg-success-soft">
            <div className="public-rail flex items-center gap-2 py-3 text-sm text-success" role="status">
              <Check className="size-4" aria-hidden="true" />
              Email verified. Sign in to create or join your organisation.
            </div>
          </div>
        ) : null}

        <section className="landing-hero public-rail">
          <div className="min-w-0">
            <p className="public-kicker">One purchase record for both sides</p>
            <h1 className="public-display mt-5 max-w-[14ch]">When the invoice doesn’t match</h1>
            <p className="public-lead mt-5">
              <strong className="font-semibold text-ink">Both sides can see why.</strong> Compare what was ordered, what arrived and what was billed in one private record. Buyers and suppliers sign approvals with their own wallets, and Pactora verifies them on Gno.land.
            </p>
            <div className="mt-8 grid gap-3 min-[390px]:grid-cols-2 sm:flex sm:flex-wrap">
              <Link to="/demo" className={buttonClass('primary', 'lg', 'h-auto min-h-12 px-3 py-2 text-center whitespace-normal sm:px-5')}>
                Explore the demo
                <ArrowRight className="public-arrow size-4" aria-hidden="true" />
              </Link>
              <Link to="/demo#onyx-proof" className={buttonClass('secondary', 'lg', 'h-auto min-h-12 px-3 py-2 text-center whitespace-normal sm:px-5')}>
                See Onyx evidence
              </Link>
            </div>
            <p className="mt-4 text-[13px] leading-5 text-ink-3">No sign-in or wallet needed for the walkthrough.</p>
          </div>

          <RecordSpecimen />
        </section>

        <section id="product" className="scroll-mt-24 border-y border-line bg-canvas">
          <div className="public-rail public-section grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,6fr)] lg:gap-16">
            <div>
              <h2 className="public-title max-w-[20ch]">
                The order is shared. The record of it usually is not.
              </h2>
            </div>
            <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
              <div>
                <h3 className="text-base font-semibold text-ink">The terms live in email</h3>
                <p className="mt-2 text-sm leading-6 text-ink-2">
                  Quantities, prices and due dates are agreed across threads, calls and a spreadsheet. Nobody can say which version both
                  sides accepted.
                </p>
              </div>
              <div>
                <h3 className="text-base font-semibold text-ink">The delivery lives somewhere else</h3>
                <p className="mt-2 text-sm leading-6 text-ink-2">
                  Receiving notes sit with operations. The invoice arrives at finance. Reconciling them means comparing three records that
                  were never designed to meet.
                </p>
              </div>
              <div className="sm:col-span-2">
                <div className="border-t border-line pt-6">
                  <p className="max-w-[62ch] text-base leading-7 text-ink">
                    Pactora gives both organisations the same record of the order, without giving either one control of the other's account.
                    The buyer keeps purchasing and finance. The supplier keeps its own customers and pricing.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-24">
          <div className="public-rail public-section">
            <div className="max-w-[42rem]">
              <p className="public-kicker">How it works</p>
              <h2 className="public-title mt-4">
                Three points where both sides agree
              </h2>
              <p className="mt-3 text-base leading-7 text-ink-2">
                Each one becomes a versioned record instead of a message in someone's inbox.
              </p>
            </div>

            <ol className="mt-8 grid divide-y divide-line border-y border-line md:grid-cols-3 md:divide-x md:divide-y-0">
              {[
                {
                  step: '01',
                  title: 'Agree the terms',
                  buyer: 'Draft the order with quantities, prices and a due date.',
                  supplier: 'Accept, decline or propose an amendment with its own revision.',
                  result: 'Both sides hold the same accepted version.'
                },
                {
                  step: '02',
                  title: 'Record the delivery',
                  buyer: 'Receive against line items and note what was accepted, damaged or rejected.',
                  supplier: 'See what arrived and what still has to be delivered.',
                  result: 'Accepted quantities, not just the shipment notice.'
                },
                {
                  step: '03',
                  title: 'Check the invoice',
                  buyer: 'Compare the invoice to the accepted terms and received quantities.',
                  supplier: 'Respond to a specific mismatch with evidence attached.',
                  result: 'A documented resolution, not a disputed email chain.'
                }
              ].map((item) => (
                <li key={item.step} className="flex min-w-0 flex-col py-5 md:px-6 md:py-6 md:first:pl-0 lg:px-8">
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-xs font-medium text-primary" aria-hidden="true">{item.step}</span>
                    <h3 className="text-xl leading-7 font-semibold tracking-tight text-ink">{item.title}</h3>
                  </div>
                  <dl className="mt-4 flex-1 space-y-3 text-sm leading-6">
                    <div>
                      <dt className="font-medium text-ink">Buyer</dt>
                      <dd className="text-ink-2">{item.buyer}</dd>
                    </div>
                    <div>
                      <dt className="font-medium text-ink">Supplier</dt>
                      <dd className="text-ink-2">{item.supplier}</dd>
                    </div>
                  </dl>
                  <p className="mt-4 flex gap-2 border-t border-line pt-3 text-[13px] leading-5 text-ink">
                    <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                    {item.result}
                  </p>
                </li>
              ))}
            </ol>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6">
              <p className="text-sm leading-6 text-ink-2">
                A supplier can join for a single order without moving its whole business onto Pactora.
              </p>
              <Link to="/demo#walkthrough" className="inline-flex min-h-11 items-center gap-2 rounded-sm text-sm font-medium text-primary underline underline-offset-4 hover:text-primary-strong">
                Follow the example order
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        <section id="verification" className="public-proof scroll-mt-24">
          <div className="public-rail public-section grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,6fr)] lg:gap-16">
            <div>
              <p className="public-kicker text-docket-muted">Verification</p>
              <h2 className="public-title mt-4">Proof of the record, not the goods</h2>
              <p className="mt-4 text-base leading-7 text-docket-muted">
                See who approved which version and when. Pactora cannot certify that a delivery physically happened.
              </p>
              <div className="mt-6 max-w-[30rem] border-t border-docket-line pt-4">
                <p className="text-sm font-medium">From a separate Onyx browser QA run</p>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-[13px] text-docket-muted">
                  <div>
                    <dt>Confirmed order actions</dt>
                    <dd className="mt-1 text-xl font-semibold text-docket-ink tabular">{verifiedActionCount}</dd>
                  </div>
                  <div>
                    <dt>Closure block</dt>
                    <dd className="mt-1 text-xl font-semibold text-docket-ink tabular">{closureHeight}</dd>
                  </div>
                </dl>
                <Link to="/demo#onyx-proof" className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-sm text-sm font-medium underline underline-offset-4 hover:text-white">
                  Inspect the Onyx evidence
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
            <div className="min-w-0">
              <ul className="divide-y divide-docket-line border-y border-docket-line">
                {[
                  {
                    title: 'Who acted',
                    body: 'Every approval names the organisation, the member and the wallet authority used. A role can be revoked, but the record of the old signature remains.'
                  },
                  {
                    title: 'What was agreed',
                    body: 'Terms, amendments, receipts, invoices and resolutions are stored as exact versions. Later edits create a new version instead of overwriting the old one.'
                  },
                  {
                    title: 'When it changed',
                    body: 'The sequence of confirmations is kept with the order, including revisions that were declined, cancelled or replaced.'
                  },
                  {
                    title: 'What is not claimed',
                    body: 'A recorded commitment is not an accounting opinion, a payment or evidence that goods arrived. Those remain business and legal questions.'
                  }
                ].map((item) => (
                  <li key={item.title} className="grid gap-1 py-4 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
                    <h3 className="text-sm leading-6 font-semibold">{item.title}</h3>
                    <p className="text-sm leading-6 text-docket-muted">{item.body}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-5 flex items-start gap-3 text-sm leading-6 text-docket-muted">
                <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                Pactora never holds customer wallet keys. Signing stays with the people and wallets your organisation authorises.
              </p>
            </div>
          </div>
        </section>

        <section className="public-rail public-section grid gap-8 md:grid-cols-2 lg:gap-16" aria-label="Buyer and supplier workspaces">
          <article className="border-t border-line pt-5">
            <p className="public-kicker">For buyers</p>
            <h2 className="public-title mt-4 max-w-[21ch]">A work queue instead of a chase list</h2>
            <ul className="mt-5 max-w-[49ch] space-y-3 text-sm leading-6 text-ink-2">
              {[
                'See which orders need your approval, which receipt needs acknowledging and which invoice has an open mismatch.',
                'Keep purchasing, receiving and finance on the same accepted version.',
                'Give an auditor read-only access to one order without adding them to the organisation.'
              ].map((line) => (
                <li key={line} className="flex gap-2.5">
                  <Check className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </article>
          <article className="border-t border-line pt-5">
            <p className="public-kicker">For suppliers</p>
            <h2 className="public-title mt-4 max-w-[21ch]">The order as the buyer actually placed it</h2>
            <ul className="mt-5 max-w-[49ch] space-y-3 text-sm leading-6 text-ink-2">
              {[
                'Accept or amend clear terms, with the revision visible to both sides.',
                'See what was accepted on delivery before an invoice is questioned.',
                'Respond to a named line-item issue with the evidence attached to that response.'
              ].map((line) => (
                <li key={line} className="flex gap-2.5">
                  <Check className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </article>
        </section>

        <section id="faq" className="scroll-mt-24 border-y border-line bg-canvas">
          <div className="public-rail public-section">
            <div className="grid gap-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,6fr)] lg:gap-16">
              <div>
                <h2 className="public-title max-w-[16ch]">Questions buyers ask first</h2>
                <p className="mt-3 max-w-[38ch] text-sm leading-6 text-ink-2">
                  What stays private, who can sign, and what happens when the two sides disagree.
                </p>
              </div>
              <div className="divide-y divide-line border-y border-line">
                {[
                  {
                    q: 'Is my purchase data public?',
                    a: 'No. Order details, documents and counterparty information are private to the organisations that share the order. The chain records commitments and approvals, not the private contents of the order.'
                  },
                  {
                    q: 'Do I need a wallet to use Pactora?',
                    a: 'Not to sign in or review records. A wallet is needed when an organisation authorises a member to sign an approval. Pactora never asks for a seed phrase or private key.'
                  },
                  {
                    q: 'Does Pactora move money?',
                    a: 'No. Pactora records the agreement, delivery evidence and invoice reconciliation. Payment terms and settlement remain between the buyer and supplier.'
                  },
                  {
                    q: 'What if two people disagree about the record?',
                    a: 'Each side can raise a discrepancy against a specific order, receipt or invoice line, attach evidence and propose a resolution. The response and the decision stay with the order.'
                  },
                  {
                    q: 'What happens when someone leaves?',
                    a: 'An owner or admin can remove their membership. Wallet authority is managed separately, so a departed member cannot keep signing for the organisation.'
                  },
                  {
                    q: 'How is this priced?',
                    a: 'Pricing has not been published. The current build is being used for pilot evaluation, and no customer is charged through this site.'
                  }
                ].map((item) => (
                  <details key={item.q} className="group">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-sm py-4 text-base leading-6 font-medium text-ink hover:text-primary-strong [&::-webkit-details-marker]:hidden">
                      {item.q}
                      <ChevronDown className="size-4 shrink-0 text-ink-3 transition-transform group-open:rotate-180" aria-hidden="true" />
                    </summary>
                    <p className="max-w-[68ch] pb-5 text-sm leading-6 text-ink-2">{item.a}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="bg-surface">
          <div className="public-rail public-section flex flex-wrap items-end justify-between gap-6">
            <div>
              <h2 className="public-title">Start with one order</h2>
              <p className="mt-3 max-w-[57ch] text-base leading-7 text-ink-2">
                Create an account, set up the buying organisation, then invite the supplier to that order. No wallet is needed to
                look around; signing needs Adena on Onyx testnet and a little GNOT for fees.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link to="/sign-up" className={buttonClass('primary', 'lg')}>
                Create an account
                <ArrowRight className="public-arrow size-4" aria-hidden="true" />
              </Link>
              <Link to="/sign-in" className={buttonClass('secondary', 'lg')}>
                Sign in
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-canvas">
        <div className="public-rail flex flex-wrap items-center justify-between gap-4 py-6 text-[13px] leading-5 text-ink-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <BrandLogo small />
            <span>The purchase record both sides can check.</span>
          </div>
          <div className="-mx-3 flex flex-wrap items-center">
            <a href="#product" className="public-nav-link">
              Product
            </a>
            <a href="#verification" className="public-nav-link">
              Verification
            </a>
            <a href="#faq" className="public-nav-link">
              FAQ
            </a>
            <Link to="/demo" className="public-nav-link">
              Demo
            </Link>
            <Link to="/sign-in" className="public-nav-link">
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

function SectionLinks({ onSelect }: { onSelect?: () => void }) {
  return nav.map(({ href, label }) => href.startsWith('/') ? (
    <Link key={href} to={href} onClick={onSelect} className="public-nav-link">{label}</Link>
  ) : (
    <a key={href} href={href} onClick={onSelect} className="public-nav-link">{label}</a>
  ));
}

function RecordSpecimen() {
  return (
    <figure className="min-w-0">
      <div className="record-docket">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3.5 sm:py-4">
          <p className="flex items-center gap-2 text-[13px] font-medium">
            <FileText className="size-4" aria-hidden="true" />
            Sample purchase record
          </p>
          <span className="font-mono text-xs text-docket-muted">PO-2026-0142</span>
        </div>

        <div className="record-sheet">
          <div className="record-inset py-4 sm:py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="text-xl font-semibold tracking-tight">Invoice check</p>
              <span className="font-mono text-xs text-ink-3">INV-2041</span>
            </div>
            <p className="mt-1 text-[13px] leading-5 text-ink-2">Northline Components and Kestrel Packaging</p>
          </div>

          <dl className="record-inset record-rule grid grid-cols-2 divide-x divide-line bg-canvas/65">
            <div className="py-4 pr-3 sm:py-5">
              <dt className="text-[13px] text-ink-2">Agreed total</dt>
              <dd className="record-total mt-1 tabular">£306.00</dd>
            </div>
            <div className="py-4 pl-4 sm:py-5 sm:pl-6">
              <dt className="text-[13px] text-ink-2">Invoiced total</dt>
              <dd className="record-total mt-1 tabular">£310.00</dd>
            </div>
          </dl>
          <div className="record-inset grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 border-y border-warning/20 bg-warning-soft py-3 text-warning">
            <p className="text-sm font-semibold">Price difference</p>
            <p className="text-xl font-semibold tabular">£4.00</p>
            <p className="col-span-2 mt-1 text-[13px] leading-5">Packing tape: £1.25 billed vs £1.15 agreed per roll</p>
          </div>

          <dl className="record-inset grid gap-x-4 gap-y-3 py-4 text-[13px] leading-5 min-[375px]:grid-cols-2 sm:py-5">
            <div>
              <dt className="text-ink-3">Delivery acknowledged</dt>
              <dd className="mt-1 font-medium">100 cartons, 40 rolls accepted</dd>
            </div>
            <div>
              <dt className="text-ink-3">Resolution</dt>
              <dd className="mt-1 font-medium">£4.00 credit agreed</dd>
            </div>
          </dl>

          <div className="record-inset flex flex-wrap items-center gap-x-3 gap-y-2 rounded-b-md border-t border-dashed border-line bg-canvas/65 py-3 text-xs text-ink-2">
            <span className="font-medium text-ink">Closure signers</span>
            <span className="inline-flex items-center gap-1"><Check className="size-3.5 text-success" aria-hidden="true" /> Buyer</span>
            <span className="inline-flex items-center gap-1"><Check className="size-3.5 text-success" aria-hidden="true" /> Supplier</span>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-xs leading-5 text-ink-3">
        Fictional example. The verified Onyx transactions are shown separately.
      </figcaption>
    </figure>
  );
}
