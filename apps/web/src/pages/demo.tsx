import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Check, CircleAlert, FileText, Info, PackageCheck, ReceiptText, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '@/components/brand';
import { OnyxEvidence } from '@/components/onyx-evidence';
import { useDocumentTitle } from '@/components/states';
import { Badge, Button } from '@/components/ui';
import { adenaDownload } from '@/lib/adena';
import { cn } from '@/lib/utils';

type Perspective = 'buyer' | 'supplier';

const sample = {
  reference: 'PO-2026-0142',
  buyer: 'Northline Components',
  supplier: 'Kestrel Packaging',
  currency: 'GBP',
  dueDate: '30 September 2026',
  lines: [
    { sku: 'CARTON-14', description: 'Corrugated carton, 400 × 300 × 300 mm', quantity: 100, unit: 'each', price: '2.60', total: '260.00' },
    { sku: 'TAPE-48', description: 'Packing tape, 48 mm × 66 m', quantity: 40, unit: 'roll', price: '1.15', total: '46.00' }
  ],
  subtotal: '306.00'
};

const steps = [
  {
    id: 'terms',
    title: 'Agree the terms',
    status: 'Revision 2 accepted',
    tone: 'success' as const,
    icon: FileText,
    buyer: {
      title: 'You draft and share the order',
      body: 'Northline purchasing records two lines, a due date and delivery notes, then shares the order with Kestrel. Sharing fixes the exact terms being proposed.',
      points: ['Quantities are entered per line, each with its own unit price.', 'The supplier can accept, decline or propose an amendment with its own revision.']
    },
    supplier: {
      title: 'You accept the version you can fulfil',
      body: 'Kestrel reviews the lines and accepts revision 2. The accepted version is the one both sides will compare deliveries and invoices against.',
      points: ['The buyer sees which revision you accepted and when.', 'A later change creates a new revision instead of overwriting this one.']
    }
  },
  {
    id: 'delivery',
    title: 'Record the delivery',
    status: 'Fully received',
    tone: 'success' as const,
    icon: PackageCheck,
    buyer: {
      title: 'You record what actually arrived',
      body: 'Receiving enters a report against each line: 100 cartons and 40 rolls accepted. A shipment notice on its own does not count as received goods.',
      points: ['Accepted, damaged and rejected quantities are recorded separately.', 'The supplier must acknowledge the report or open an issue about it.']
    },
    supplier: {
      title: 'You see the accepted quantities',
      body: 'Kestrel sees exactly what Northline accepted against each line, then acknowledges the receiving report. If the two sides disagree, the report stays open as an issue.',
      points: ['The supplier is not asked to trust a summary in an email.', 'Evidence attached to a report stays with the order.']
    }
  },
  {
    id: 'invoice',
    title: 'Check the invoice',
    status: '1 difference found',
    tone: 'warning' as const,
    icon: ReceiptText,
    buyer: {
      title: 'You compare the invoice to the record',
      body: 'Finance records invoice INV-2041 as written — £310.00 — then runs a check against the accepted terms and the receiving report. The tape line is £0.10 per roll above the agreed price: a £4.00 difference.',
      points: ['The invoice is stored as written; corrections become a new version.', 'A check names the line and amount in question, not a vague rejection.']
    },
    supplier: {
      title: 'You answer a named difference',
      body: 'Kestrel sees the specific line and amount under question, then responds with a credit note for £4.00 attached to its answer.',
      points: ['The response is visible to both sides on the same order.', 'Nothing is settled until the buyer accepts the proposed resolution.']
    }
  },
  {
    id: 'resolution',
    title: 'Resolve and close',
    status: 'Closed with agreement',
    tone: 'success' as const,
    icon: ShieldCheck,
    buyer: {
      title: 'You accept the resolution and close',
      body: 'Northline finance accepts the credit note. The invoice is corrected to version 2 at £306.00, and the original stays in the order history. Once receipts are acknowledged and no issues remain, the order can be proposed for closure.',
      points: ['Closure is a separate signed step, not an automatic side effect.', 'The other party must accept closure from its own authorised wallet.']
    },
    supplier: {
      title: 'You propose, then confirm the close',
      body: 'Kestrel proposes the £4.00 credit note against the invoice line. When Northline accepts it, the supplier confirms closure — the order ends with both signatures on the record.',
      points: ['A partial resolution can keep an issue open for a later step.', 'The order history keeps the original invoice, the correction and both decisions.']
    }
  }
] as const;

const chainRole = {
  terms: 'The realm enforces which wallet can offer or accept the exact revision. Only a commitment to the private terms goes on-chain.',
  delivery: 'The realm records the signed receipt and the counterparty’s decision. It cannot tell whether goods physically arrived.',
  invoice: 'Pactora checks prices and quantities off-chain. If the parties dispute a difference, an authorised wallet signs a commitment to that issue.',
  resolution: 'Resolution and closure each require the other organisation’s approval. The realm rejects an incorrect signer, stale revision or expired request.'
};

export function DemoPage() {
  useDocumentTitle('Judge walkthrough and Onyx evidence');
  const { hash } = useLocation();
  const [perspective, setPerspective] = useState<Perspective>('buyer');
  const [active, setActive] = useState(steps[0].id as string);
  const step = steps.find((row) => row.id === active) ?? steps[0];
  const stepIndex = steps.indexOf(step);
  const view = perspective === 'buyer' ? step.buyer : step.supplier;
  const StepIcon = step.icon;

  useEffect(() => {
    if (hash === '#walkthrough' || hash === '#onyx-proof') document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash]);

  return (
    <div className="min-h-screen bg-canvas">
      <a href="#main" className="sr-only-focusable fixed top-3 left-3 z-50 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white">
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-line bg-canvas">
        <div className="mx-auto flex h-16 w-full max-w-[1120px] items-center gap-4 px-5 sm:px-8">
          <Link to="/" className="inline-flex min-h-11 items-center rounded-md" aria-label="Pactora home">
            <BrandLogo />
          </Link>
          <span className="hidden h-5 w-px bg-line sm:block" aria-hidden="true" />
          <span className="hidden text-[13px] text-ink-2 sm:block">Guided tour</span>
          <div className="ml-auto flex items-center gap-2">
            <Link to="/sign-in" className="hidden rounded-md px-3 py-2 text-[13px] font-medium text-ink-2 hover:text-ink sm:block">
              Sign in
            </Link>
            <Link
              to="/sign-up"
              className="inline-flex h-10 items-center rounded-md bg-primary px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-primary-strong sm:h-9"
            >
              Create account
            </Link>
          </div>
        </div>
      </header>

      <main id="main">
        <section className="mx-auto w-full max-w-[1120px] px-5 pt-10 pb-8 sm:px-8 sm:pt-14">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info" dot={false}>
              Sample data
            </Badge>
            <span className="text-[12.5px] text-ink-3">Read-only tour · no sign-in or wallet needed</span>
          </div>
          <h1 className="mt-4 max-w-[24ch] text-[clamp(28px,4.4vw,42px)] leading-[1.08] font-semibold tracking-[-0.03em] text-ink">
            Follow one purchase order from agreed terms to a closed issue.
          </h1>
          <p className="mt-4 max-w-[62ch] text-[15px] leading-[26px] text-ink-2">
            An invoice overcharges for one item. Follow four steps to see how the buyer finds the difference, the supplier corrects it, and both sides sign closure.
          </p>

          <div className="mt-6 flex flex-wrap gap-2.5">
            <a href="#walkthrough" className="inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-white hover:bg-primary-strong">
              Start the walkthrough <ArrowRight className="size-4" aria-hidden="true" />
            </a>
            <a href="#onyx-proof" className="inline-flex min-h-11 items-center rounded-md border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-2">See Onyx evidence</a>
          </div>
          <p className="mt-3 text-xs leading-5 text-ink-2">The walkthrough is fictional. The real testnet evidence is shown separately below.</p>
        </section>

        <section aria-label="Sample order summary" className="mx-auto w-full max-w-[1120px] px-5 pb-8 sm:px-8">
          <div className="overflow-hidden rounded-lg border border-line bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[12.5px] text-ink">{sample.reference}</span>
                <span className="text-ink-3" aria-hidden="true">
                  ·
                </span>
                <span className="text-[12.5px] text-ink-2">Purchase order</span>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="neutral" dot={false}>
                  Sample
                </Badge>
                <Badge tone="success">Order closed</Badge>
              </div>
            </div>
            <dl className="grid gap-x-8 gap-y-4 px-5 py-4 text-[13px] sm:grid-cols-3">
              <div>
                <dt className="text-xs text-ink-3">Buyer</dt>
                <dd className="mt-0.5 font-medium text-ink">{sample.buyer}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-3">Supplier</dt>
                <dd className="mt-0.5 font-medium text-ink">{sample.supplier}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-3">Agreed total · due {sample.dueDate}</dt>
                <dd className="mt-0.5 font-medium tabular text-ink">£{sample.subtotal}</dd>
              </div>
            </dl>
            <details className="border-t border-line">
              <summary className="min-h-11 cursor-pointer rounded-md px-5 py-3 text-[13px] font-medium text-ink">See sample order lines</summary>
              <div className="overflow-x-auto border-t border-line" role="region" aria-label="Sample order lines" tabIndex={0}>
              <table className="w-full min-w-[560px] text-left text-[13px]">
                <caption className="sr-only">Sample order lines</caption>
                <thead>
                  <tr className="border-b border-line bg-canvas/60 text-xs text-ink-3">
                    <th scope="col" className="px-5 py-2.5 font-medium">
                      SKU
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-medium">
                      Description
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">
                      Quantity
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">
                      Unit price
                    </th>
                    <th scope="col" className="px-5 py-2.5 text-right font-medium">
                      Line total
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {sample.lines.map((line) => (
                    <tr key={line.sku}>
                      <td className="px-5 py-3 font-mono text-[12px] whitespace-nowrap text-ink-2">{line.sku}</td>
                      <td className="px-3 py-3 text-ink">{line.description}</td>
                      <td className="px-3 py-3 text-right tabular whitespace-nowrap text-ink-2">
                        {line.quantity} {line.unit}
                      </td>
                      <td className="px-3 py-3 text-right tabular whitespace-nowrap text-ink-2">£{line.price}</td>
                      <td className="px-5 py-3 text-right tabular whitespace-nowrap text-ink">£{line.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </details>
          </div>
        </section>

        <section id="walkthrough" aria-label="Guided steps" className="mx-auto w-full max-w-[1120px] scroll-mt-24 px-5 pb-14 sm:px-8 sm:pb-20">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] lg:items-start lg:gap-8">
            <div className="flex flex-col gap-6">
              <fieldset className="min-w-0">
                <legend className="mb-2 text-[13px] font-medium text-ink">View as</legend>
                <div className="grid min-w-0 grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'buyer', label: 'Buyer', hint: sample.buyer },
                      { id: 'supplier', label: 'Supplier', hint: sample.supplier }
                    ] as const
                  ).map((option) => {
                    const selected = perspective === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setPerspective(option.id)}
                        className={cn(
                          'flex min-h-14 min-w-0 flex-col items-start rounded-md border px-3.5 py-2.5 text-left transition-colors',
                          selected
                            ? 'border-primary bg-primary-soft text-primary-strong'
                            : 'border-line bg-surface text-ink hover:bg-surface-2'
                        )}
                      >
                        <span className="flex w-full items-center justify-between gap-2 text-[13px] font-medium">
                          {option.label}
                          {selected ? <Check className="size-3.5 shrink-0" aria-hidden="true" /> : null}
                        </span>
                        <span className="mt-0.5 break-words text-[11.5px] text-ink-2">{option.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <ol className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line lg:grid-cols-1">
                {steps.map((row, index) => {
                  const Icon = row.icon;
                  const selected = row.id === step.id;
                  return (
                    <li key={row.id} className="min-w-0 bg-surface">
                      <button
                        type="button"
                        aria-current={selected ? 'step' : undefined}
                        onClick={() => setActive(row.id)}
                        className={cn(
                          'flex h-full w-full items-start gap-2 px-3 py-3 text-left transition-colors sm:gap-3 sm:px-4',
                          selected ? 'bg-primary-soft/60' : 'hover:bg-surface-2'
                        )}
                      >
                        <span
                          className={cn(
                            'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular',
                            selected ? 'bg-primary text-white' : 'bg-surface-2 text-ink-2'
                          )}
                        >
                          {index + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={cn('block text-[13px] font-medium', selected ? 'text-primary-strong' : 'text-ink')}>
                            {row.title}
                          </span>
                          <span className="mt-0.5 block text-[11.5px] text-ink-2">{row.status}</span>
                        </span>
                        <Icon className={cn('mt-0.5 hidden size-4 shrink-0 sm:block', selected ? 'text-primary' : 'text-ink-3')} aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className="min-w-0 rounded-lg border border-line bg-surface">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md bg-surface-2 text-ink-2">
                    <StepIcon className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-xs text-ink-3">
                      Step {stepIndex + 1} of {steps.length} ·{' '}
                      {perspective === 'buyer' ? 'Buyer view' : 'Supplier view'}
                    </p>
                    <h2 className="mt-0.5 text-[15px] font-semibold text-ink">{view.title}</h2>
                  </div>
                </div>
                <Badge tone={step.tone}>{step.status}</Badge>
              </div>

              <div className="flex flex-col gap-5 px-5 py-5">
                <p className="text-sm leading-6 text-ink-2">{view.body}</p>

                <ul className="space-y-2.5">
                  {view.points.map((point) => (
                    <li key={point} className="flex gap-2.5 text-[13px] leading-5 text-ink-2">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden="true" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>

                <StepSpecimen id={step.id} />

                <div className="border-l-2 border-primary pl-3">
                  <p className="text-[13px] font-semibold text-ink">What Gno does here</p>
                  <p className="mt-1 text-[13px] leading-5 text-ink-2">{chainRole[step.id]}</p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                  <Button variant="secondary" disabled={stepIndex === 0} onClick={() => setActive(steps[stepIndex - 1].id)}>Previous step</Button>
                  {stepIndex < steps.length - 1 ? (
                    <Button variant="primary" onClick={() => setActive(steps[stepIndex + 1].id)}>Next step <ArrowRight className="size-4" aria-hidden="true" /></Button>
                  ) : <a href="#onyx-proof" className="inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-white hover:bg-primary-strong">See Onyx evidence</a>}
                </div>
              </div>
            </div>
          </div>
        </section>

        <OnyxEvidence />

        <section className="border-b border-line bg-surface">
          <div className="mx-auto w-full max-w-[1120px] px-5 py-12 sm:px-8 sm:py-14">
            <h2 className="text-[20px] leading-7 font-semibold tracking-[-0.02em] text-ink">What this tour does and does not claim</h2>
            <div className="mt-6 grid gap-6 sm:grid-cols-3">
              <div>
                <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                  <Info className="size-3.5 text-info" aria-hidden="true" />
                  Sample, not customer data
                </p>
                <p className="mt-1.5 text-[13px] leading-[21px] text-ink-2">
                  The organisations, order, amounts and references are invented for this walkthrough. No real customer or
                  supplier record is shown.
                </p>
              </div>
              <div>
                <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                  <CircleAlert className="size-3.5 text-warning" aria-hidden="true" />
                  No simulated signing
                </p>
                <p className="mt-1.5 text-[13px] leading-[21px] text-ink-2">
                  The sample walkthrough does not connect a wallet or broadcast. The evidence above comes from a separate confirmed Onyx run.
                </p>
              </div>
              <div>
                <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                  <ShieldCheck className="size-3.5 text-success" aria-hidden="true" />
                  Keys stay with people
                </p>
                <p className="mt-1.5 text-[13px] leading-[21px] text-ink-2">
                  The tour needs no wallet. In the product, approvals are signed in the member’s own wallet and Pactora
                  never holds a private key.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-[1120px] px-5 py-12 sm:px-8 sm:py-16">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-[24px] leading-[32px] font-semibold tracking-[-0.025em] text-ink">Try it on a real order.</h2>
              <p className="mt-2 max-w-[52ch] text-sm leading-6 text-ink-2">
                Create an account, set up your organisation, then invite a supplier to one order. The tour above uses the
                same screens you will work in.
              </p>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Link
                to="/sign-up"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-medium text-white transition-colors hover:bg-primary-strong"
              >
                Create an account
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link
                to="/"
                className="inline-flex h-11 items-center justify-center rounded-md border border-line bg-surface px-5 text-sm font-medium text-ink transition-colors hover:bg-surface-2"
              >
                Back to home
              </Link>
            </div>
          </div>
          <div className="mt-6 rounded-md border border-line bg-surface p-4">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
              <Info className="size-3.5 text-primary" aria-hidden="true" />
              No Adena or testnet GNOT?
            </p>
            <p className="mt-1.5 max-w-[78ch] text-[13px] leading-[21px] text-ink-2">
              You can still create an account and review the workspace. Approving an organisation, linking a wallet and signing
              an order need Adena switched to the Onyx testnet with a little GNOT for fees. Install Adena, add the Onyx network,
              then use the official Gno faucet. Without them, the walkthrough above shows the complete signed flow without
              pretending a local action happened on testnet.
            </p>
            <div className="mt-2 flex flex-wrap gap-x-4">
              <a href={adenaDownload} target="_blank" rel="noreferrer" className="inline-flex items-center py-1 text-[13px] font-medium text-primary hover:underline">
                Get Adena
              </a>
              <a href="https://faucet.gno.land" target="_blank" rel="noreferrer" className="inline-flex items-center py-1 text-[13px] font-medium text-primary hover:underline">
                Open the Gno faucet
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-3 px-5 py-7 text-[12.5px] leading-5 text-ink-3 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <BrandLogo small />
            <span>The purchase record both sides can check.</span>
          </div>
          <div className="-my-2 flex flex-wrap items-center gap-x-4 gap-y-0">
            <Link to="/" className="inline-flex items-center py-2 hover:text-ink-2">
              Home
            </Link>
            <Link to="/sign-in" className="inline-flex items-center py-2 hover:text-ink-2">
              Sign in
            </Link>
            <Link to="/sign-up" className="inline-flex items-center py-2 hover:text-ink-2">
              Create account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

function StepSpecimen({ id }: { id: string }) {
  if (id === 'terms') {
    return (
      <Specimen title="Accepted revision" caption="The terms both organisations hold after acceptance.">
        <dl className="grid gap-x-6 gap-y-3 text-[12.5px] sm:grid-cols-2">
          <Row label="Revision" value="2 · accepted" />
          <Row label="Due date" value={sample.dueDate} />
          <Row label="Currency" value={`${sample.currency} · agreed`} />
          <Row label="Lines" value="2 · Cartons and tape" />
        </dl>
      </Specimen>
    );
  }
  if (id === 'delivery') {
    return (
      <Specimen title="Receiving report DN-3311" caption="Accepted quantities, not just a shipment notice.">
        <SpecimenTable
          head={['SKU', 'Delivered', 'Accepted', 'Status']}
          rows={[
            ['CARTON-14', '100 each', '100 each', 'Accepted'],
            ['TAPE-48', '40 roll', '40 roll', 'Accepted']
          ]}
        />
        <p className="mt-3 text-[12px] leading-5 text-ink-3">Acknowledged by the supplier on 8 September 2026.</p>
      </Specimen>
    );
  }
  if (id === 'invoice') {
    return (
      <Specimen title="Invoice check · INV-2041" caption="Compared with accepted terms and receiving report.">
        <SpecimenTable
          head={['Line', 'Agreed', 'Invoiced', 'Result']}
          rows={[
            ['CARTON-14 × 100', '£260.00', '£260.00', 'Matched'],
            ['TAPE-48 × 40', '£46.00', '£50.00', '£4.00 difference']
          ]}
        />
        <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 border-t border-line pt-3 text-[12.5px]">
          <span className="text-ink-2">Invoice total as written</span>
          <span className="tabular font-medium text-ink">£310.00</span>
        </div>
      </Specimen>
    );
  }
  return (
    <Specimen title="Resolution and closure" caption="The credit note and the corrected invoice stay in history.">
      <ol className="flex flex-col gap-3">
        <TimelineRow title="Resolution proposed" meta="Supplier · £4.00 credit note CN-88" tone="warning" />
        <TimelineRow title="Resolution accepted" meta="Buyer finance · invoice corrected to version 2" tone="success" />
        <TimelineRow title="Closure accepted" meta="Both signatures · order closed" tone="success" />
      </ol>
      <p className="mt-3 text-[12px] leading-5 text-ink-3">
        Original invoice INV-2041 v1 (£310.00) remains in the version history. Current version: v2, £306.00.
      </p>
    </Specimen>
  );
}

function Specimen({ title, caption, children }: { title: string; caption: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-md border border-line bg-canvas/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] font-medium text-ink">{title}</p>
        <span className="rounded-sm border border-line bg-surface px-1.5 py-0.5 text-[10.5px] font-medium tracking-wide text-ink-3">
          SAMPLE
        </span>
      </div>
      <div className="mt-3">{children}</div>
      <p className="mt-3 text-[12px] leading-5 text-ink-3">{caption}</p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11.5px] text-ink-3">{label}</dt>
      <dd className="mt-0.5 font-medium text-ink">{value}</dd>
    </div>
  );
}

function SpecimenTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto" role="region" aria-label="Sample comparison table" tabIndex={0}>
      <table className="w-full min-w-[360px] text-left text-[12.5px]">
        <thead>
          <tr className="border-b border-line text-[11.5px] text-ink-3">
            {head.map((cell, index) => (
              <th key={cell} scope="col" className={cn('py-2 font-medium', index > 0 ? 'text-right' : 'pr-3')}>
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <tr key={row[0]}>
              {row.map((cell, index) => (
                <td
                  key={`${row[0]}-${index}`}
                  className={cn(
                    'py-2.5',
                    index > 0 ? 'text-right tabular whitespace-nowrap' : 'pr-3 whitespace-nowrap text-ink-2',
                    index === row.length - 1 && /difference/i.test(cell) ? 'font-medium text-warning' : 'text-ink'
                  )}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TimelineRow({ title, meta, tone }: { title: string; meta: string; tone: 'success' | 'warning' }) {
  return (
    <li className="flex items-start gap-3">
      <span
        className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', tone === 'success' ? 'bg-success' : 'bg-warning')}
        aria-hidden="true"
      />
      <div className="min-w-0">
        <p className="text-[12.5px] font-medium text-ink">{title}</p>
        <p className="mt-0.5 text-[11.5px] text-ink-2">{meta}</p>
      </div>
    </li>
  );
}
