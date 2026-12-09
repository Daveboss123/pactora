import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, Menu, ShieldCheck, X } from 'lucide-react';
import { BrandLogo } from '@/components/brand';
import { useDocumentTitle } from '@/components/states';
import { Badge } from '@/components/ui';
import { closureHeight, verifiedActionCount } from '@/lib/onyx-proof';
import { showcaseOnly } from '@/lib/release-mode';
import { cn } from '@/lib/utils';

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
  const verified = !showcaseOnly && search.get('verified') === 'true';
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-screen bg-canvas">
      <a href="#main" className="sr-only-focusable fixed top-3 left-3 z-50 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/95">
        <div className="mx-auto flex h-16 w-full max-w-[1120px] items-center gap-4 px-5 sm:px-8 lg:gap-8">
          <Link to="/" className="inline-flex min-h-11 items-center rounded-md" aria-label="Pactora home">
            <BrandLogo />
          </Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label="Sections">
            {nav.map((item) =>
              item.href.startsWith('/') ? (
                <Link
                  key={item.href}
                  to={item.href}
                  className="rounded-md px-2.5 py-1.5 text-[13px] font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  {item.label}
                </Link>
              ) : (
                <a
                  key={item.href}
                  href={item.href}
                  className="rounded-md px-2.5 py-1.5 text-[13px] font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  {item.label}
                </a>
              )
            )}
          </nav>
          {showcaseOnly ? <span className="ml-auto hidden text-xs text-ink-2 md:inline">Read-only preview</span> : <div className="ml-auto hidden items-center gap-2 md:flex">
            <Link to="/sign-in" className="rounded-md px-3 py-2 text-[13px] font-medium text-ink-2 hover:text-ink">
              Sign in
            </Link>
            <Link
              to="/sign-up"
              className="inline-flex h-10 items-center rounded-md bg-primary px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-primary-strong sm:h-9"
            >
              Create account
            </Link>
          </div>}
          <button
            type="button"
            className="ml-auto flex size-10 items-center justify-center rounded-md text-ink-2 hover:bg-surface-2 md:hidden"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
          </button>
        </div>
        {open ? (
          <div className="border-t border-line bg-surface px-5 py-4 md:hidden">
            <nav className="flex flex-col" aria-label="Sections">
              {nav.map((item) =>
                item.href.startsWith('/') ? (
                  <Link
                    key={item.href}
                    to={item.href}
                    onClick={() => setOpen(false)}
                    className="rounded-md px-2 py-2.5 text-sm font-medium text-ink-2 hover:bg-surface-2 hover:text-ink"
                  >
                    {item.label}
                  </Link>
                ) : (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className="rounded-md px-2 py-2.5 text-sm font-medium text-ink-2 hover:bg-surface-2 hover:text-ink"
                  >
                    {item.label}
                  </a>
                )
              )}
            </nav>
            {showcaseOnly ? <p className="mt-3 border-t border-line pt-3 text-xs text-ink-2">Read-only preview · no sign-in or wallet needed</p> : <div className="mt-3 flex flex-col gap-2 border-t border-line pt-4">
              <Link
                to="/sign-in"
                className="inline-flex h-11 items-center justify-center rounded-md border border-line bg-surface text-sm font-medium text-ink"
              >
                Sign in
              </Link>
              <Link
                to="/sign-up"
                className="inline-flex h-11 items-center justify-center rounded-md bg-primary text-sm font-medium text-white"
              >
                Create account
              </Link>
            </div>}
          </div>
        ) : null}
      </header>

      <main id="main">
        {verified ? (
          <div className="border-b border-success/25 bg-success-soft">
            <div className="mx-auto flex max-w-[1120px] items-center gap-2 px-5 py-3 text-[13px] text-success sm:px-8" role="status">
              <Check className="size-4" aria-hidden="true" />
              Email verified. Sign in to create or join your organisation.
            </div>
          </div>
        ) : null}

        <section className="mx-auto w-full max-w-[1120px] px-5 pt-12 pb-14 sm:px-8 sm:pt-16 sm:pb-20 lg:grid lg:grid-cols-[minmax(0,1fr)_460px] lg:items-center lg:gap-12">
          <div>
            <p className="text-[13px] font-medium text-primary">Purchase records for buyer and supplier</p>
            <h1 className="mt-4 max-w-[19ch] text-[clamp(34px,5.8vw,56px)] leading-[1.04] font-semibold tracking-[-0.038em] text-ink">
              When an invoice doesn't match, both sides can see why.
            </h1>
            <p className="mt-5 max-w-[52ch] text-[15px] leading-[26px] text-ink-2">
              Compare the invoice with what you agreed and what arrived. Pactora gives buyers and suppliers one private record, with approvals signed in their own wallets and verified on Gno.land.
            </p>
            <div className="mt-7 flex flex-col gap-2.5 sm:flex-row">
              <Link
                to="/demo"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-medium text-white transition-colors hover:bg-primary-strong"
              >
                Explore the demo
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link
                to="/demo#onyx-proof"
                className="inline-flex h-11 items-center justify-center rounded-md border border-line bg-surface px-5 text-sm font-medium text-ink transition-colors hover:bg-surface-2"
              >
                See Onyx evidence
              </Link>
            </div>
            <p className="mt-4 text-[12.5px] leading-5 text-ink-2">No sign-in or wallet needed for the walkthrough.</p>
            <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-line pt-4 text-xs text-ink-2">
              <div><dt>Verified order actions</dt><dd className="mt-0.5 text-base font-semibold text-ink tabular">{verifiedActionCount} on Onyx</dd></div>
              <div><dt>Final closure on testnet</dt><dd className="mt-0.5 text-base font-semibold text-ink tabular">Block {closureHeight}</dd></div>
            </dl>
          </div>

          <RecordSpecimen />
        </section>

        <section id="product" className="scroll-mt-24 border-y border-line bg-surface">
          <div className="mx-auto grid w-full max-w-[1120px] gap-10 px-5 py-14 sm:px-8 sm:py-16 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-16">
            <div>
              <h2 className="text-[22px] leading-[30px] font-semibold tracking-[-0.02em] text-ink">
                The order is shared. The record of it usually is not.
              </h2>
            </div>
            <div className="grid gap-8 sm:grid-cols-2">
              <div>
                <h3 className="text-[13px] font-semibold text-ink">The terms live in email</h3>
                <p className="mt-1.5 text-sm leading-6 text-ink-2">
                  Quantities, prices and due dates are agreed across threads, calls and a spreadsheet. Nobody can say which version both
                  sides accepted.
                </p>
              </div>
              <div>
                <h3 className="text-[13px] font-semibold text-ink">The delivery lives somewhere else</h3>
                <p className="mt-1.5 text-sm leading-6 text-ink-2">
                  Receiving notes sit with operations. The invoice arrives at finance. Reconciling them means comparing three records that
                  were never designed to meet.
                </p>
              </div>
              <div className="sm:col-span-2">
                <div className="border-t border-line pt-6">
                  <p className="max-w-[62ch] text-sm leading-6 text-ink">
                    Pactora gives both organisations the same record of the order, without giving either one control of the other's account.
                    The buyer keeps purchasing and finance. The supplier keeps its own customers and pricing.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-24">
          <div className="mx-auto w-full max-w-[1120px] px-5 py-14 sm:px-8 sm:py-20">
            <div className="max-w-[640px]">
              <p className="text-[13px] font-medium text-primary">How it works</p>
              <h2 className="mt-3 text-[26px] leading-[34px] font-semibold tracking-[-0.025em] text-ink">
                Three points where the two sides have to agree.
              </h2>
              <p className="mt-2.5 text-sm leading-6 text-ink-2">
                Each one becomes a versioned record instead of a message in someone's inbox.
              </p>
            </div>

            <ol className="mt-10 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3">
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
                <li key={item.step} className="bg-surface p-6">
                  <p className="font-mono text-[12px] font-medium text-primary">{item.step}</p>
                  <h3 className="mt-3 text-[15px] leading-6 font-semibold text-ink">{item.title}</h3>
                  <dl className="mt-4 space-y-3 text-[13px] leading-5">
                    <div>
                      <dt className="font-medium text-ink-2">Buyer</dt>
                      <dd className="mt-0.5 text-ink-2">{item.buyer}</dd>
                    </div>
                    <div>
                      <dt className="font-medium text-ink-2">Supplier</dt>
                      <dd className="mt-0.5 text-ink-2">{item.supplier}</dd>
                    </div>
                  </dl>
                  <p className="mt-4 border-t border-line pt-3 text-[12.5px] leading-5 text-ink">{item.result}</p>
                </li>
              ))}
            </ol>

            <div className="mt-6 flex flex-col gap-3 rounded-lg border border-line bg-surface-2/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[13px] leading-5 text-ink-2">
                A supplier can join for a single order without moving its whole business onto Pactora.
              </p>
              <Link to="/demo#walkthrough" className="inline-flex min-h-11 items-center text-[13px] font-medium text-primary underline hover:text-primary-strong">
                Follow the example order
              </Link>
            </div>
          </div>
        </section>

        <section id="verification" className="scroll-mt-24 border-y border-line bg-surface">
          <div className="mx-auto w-full max-w-[1120px] px-5 py-14 sm:px-8 sm:py-20">
            <div className="grid gap-10 lg:grid-cols-[340px_minmax(0,1fr)] lg:gap-16">
              <div>
                <p className="text-[13px] font-medium text-primary">Verification</p>
                <h2 className="mt-3 text-[26px] leading-[34px] font-semibold tracking-[-0.025em] text-ink">
                  Proof of the record. Not a promise about the goods.
                </h2>
                <p className="mt-3 text-sm leading-6 text-ink-2">
                  Pactora can show who approved what, and that the approved version has not changed since. It cannot certify that a
                  delivery physically happened.
                </p>
                <div className="mt-6 flex items-start gap-3 rounded-md border border-line bg-canvas px-4 py-3.5">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ink-2" aria-hidden="true" />
                  <p className="text-[12.5px] leading-5 text-ink-2">
                    Pactora never holds customer wallet keys. Signing stays with the people and wallets your organisation authorises.
                  </p>
                </div>
              </div>
              <ul className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2">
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
                  <li key={item.title} className="bg-surface p-5">
                    <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                      <Check className="size-3.5 text-success" aria-hidden="true" />
                      {item.title}
                    </h3>
                    <p className="mt-2 text-[13px] leading-[21px] text-ink-2">{item.body}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-[1120px] px-5 py-14 sm:px-8 sm:py-20">
          <div className="grid gap-6 lg:grid-cols-2">
            <article className="rounded-lg border border-line bg-surface p-6 sm:p-7">
              <Badge tone="neutral" dot={false}>
                For buyers
              </Badge>
              <h2 className="mt-4 text-xl leading-7 font-semibold tracking-[-0.015em] text-ink">A work queue instead of a chase list.</h2>
              <ul className="mt-4 space-y-2.5 text-[13px] leading-5 text-ink-2">
                {[
                  'See which orders need your approval, which receipt needs acknowledging and which invoice has an open mismatch.',
                  'Keep purchasing, receiving and finance on the same accepted version.',
                  'Give an auditor read-only access to one order without adding them to the organisation.'
                ].map((line) => (
                  <li key={line} className="flex gap-2.5">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden="true" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </article>
            <article className="rounded-lg border border-line bg-surface p-6 sm:p-7">
              <Badge tone="neutral" dot={false}>
                For suppliers
              </Badge>
              <h2 className="mt-4 text-xl leading-7 font-semibold tracking-[-0.015em] text-ink">The order, as the buyer actually placed it.</h2>
              <ul className="mt-4 space-y-2.5 text-[13px] leading-5 text-ink-2">
                {[
                  'Accept or amend clear terms, with the revision visible to both sides.',
                  'See what was accepted on delivery before an invoice is questioned.',
                  'Respond to a named line-item issue with the evidence attached to that response.'
                ].map((line) => (
                  <li key={line} className="flex gap-2.5">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden="true" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </article>
          </div>
        </section>

        <section id="faq" className="scroll-mt-24 border-t border-line bg-surface">
          <div className="mx-auto w-full max-w-[1120px] px-5 py-14 sm:px-8 sm:py-20">
            <div className="grid gap-10 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-16">
              <div>
                <h2 className="text-[26px] leading-[34px] font-semibold tracking-[-0.025em] text-ink">Questions buyers ask first.</h2>
                <p className="mt-2.5 text-sm leading-6 text-ink-2">
                  If something here is unclear, it should be fixed in the product rather than explained in a call.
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
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[14px] leading-6 font-medium text-ink [&::-webkit-details-marker]:hidden">
                      {item.q}
                      <ChevronDown className="size-4 shrink-0 text-ink-3 transition-transform group-open:rotate-180" aria-hidden="true" />
                    </summary>
                    <p className="max-w-[68ch] pb-5 text-[13px] leading-6 text-ink-2">{item.a}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="border-t border-line bg-canvas">
          <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-5 px-5 py-12 sm:flex-row sm:items-end sm:justify-between sm:px-8 sm:py-14">
            <div>
              <h2 className="text-[24px] leading-[32px] font-semibold tracking-[-0.025em] text-ink">{showcaseOnly ? 'See the complete order flow.' : 'Start with one order.'}</h2>
              <p className="mt-2 max-w-[50ch] text-sm leading-6 text-ink-2">
                {showcaseOnly ? 'Follow the buyer and supplier from agreement to closure, then inspect proof from a separate Onyx testnet run.' : 'Create an account, set up the buying organisation, then invite the supplier to that order.'}
              </p>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Link
                to={showcaseOnly ? '/demo' : '/sign-up'}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-medium text-white transition-colors hover:bg-primary-strong"
              >
                {showcaseOnly ? 'Open the walkthrough' : 'Create an account'}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link
                to={showcaseOnly ? '/demo#onyx-proof' : '/sign-in'}
                className="inline-flex h-11 items-center justify-center rounded-md border border-line bg-surface px-5 text-sm font-medium text-ink transition-colors hover:bg-surface-2"
              >
                {showcaseOnly ? 'See Onyx evidence' : 'Sign in'}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-4 px-5 py-8 text-[12.5px] leading-5 text-ink-3 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <BrandLogo small />
            <span>The purchase record both sides can check.</span>
          </div>
          <div className="-my-2 flex flex-wrap items-center gap-x-4 gap-y-0">
            <a href="#product" className="inline-flex items-center py-2 hover:text-ink-2">
              Product
            </a>
            <a href="#verification" className="inline-flex items-center py-2 hover:text-ink-2">
              Verification
            </a>
            <a href="#faq" className="inline-flex items-center py-2 hover:text-ink-2">
              FAQ
            </a>
            <Link to="/demo" className="inline-flex items-center py-2 hover:text-ink-2">
              Demo
            </Link>
            {!showcaseOnly ? <Link to="/sign-in" className="inline-flex items-center py-2 hover:text-ink-2">
              Sign in
            </Link> : null}
          </div>
        </div>
      </footer>
    </div>
  );
}

function RecordSpecimen() {
  const rows = [
    { label: 'Terms', value: 'Both sides agreed to £306.00', meta: 'Revision 2 · cartons and packing tape', tone: 'success' as const },
    { label: 'Delivery', value: 'Supplier acknowledged receipt', meta: '100 cartons and 40 rolls accepted', tone: 'success' as const },
    { label: 'Invoice', value: '£4.00 price difference', meta: 'Packing tape was billed above the agreed unit price', tone: 'warning' as const },
    { label: 'Resolution', value: 'Credit agreed; order closed', meta: 'Invoice corrected; both sides signed closure', tone: 'success' as const }
  ];

  return (
    <div className="mt-10 lg:mt-0">
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <div>
            <p className="text-[13px] font-semibold text-ink">Purchase record</p>
            <span className="font-mono text-[12px] text-ink-2">PO-2026-0142</span>
          </div>
          <Badge tone="neutral" dot={false}>Sample record</Badge>
        </div>

        <div className="px-5 py-4">
          <ol>
            {rows.map((row, index) => (
              <li key={row.label} className="relative flex gap-3.5 pb-5 last:pb-0">
                {index < rows.length - 1 ? (
                  <span className="absolute top-5 bottom-0 left-[7px] w-px bg-line" aria-hidden="true" />
                ) : null}
                <span className="relative mt-1 flex size-3.5 shrink-0 items-center justify-center rounded-full border border-line bg-surface">
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      row.tone === 'success' ? 'bg-success' : row.tone === 'warning' ? 'bg-warning' : 'bg-info'
                    )}
                    aria-hidden="true"
                  />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <p className="text-[12.5px] font-medium text-ink">
                      <span className="block text-xs text-ink-2">{row.label}</span> {row.value}
                    </p>
                  </div>
                  <p className="mt-0.5 text-[12px] leading-5 text-ink-3">{row.meta}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="border-t border-line bg-canvas/60 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
            <span className="font-medium text-ink">Closure signers</span>
            <span className="inline-flex items-center gap-1"><Check className="size-3 text-success" aria-hidden="true" /> Buyer</span>
            <span className="inline-flex items-center gap-1"><Check className="size-3 text-success" aria-hidden="true" /> Supplier</span>
          </div>
        </div>
      </div>
      <p className="mt-3 text-[12px] leading-5 text-ink-3">
        Fictional example. The verified Onyx transactions are shown separately in the demo.
      </p>
    </div>
  );
}
