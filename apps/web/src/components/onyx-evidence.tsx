import { ArrowUpRight, ShieldCheck } from 'lucide-react';
import { closureHeight, onyxRealm, proofHighlights, verifiedActionCount } from '@/lib/onyx-proof';
import { Badge, CopyButton } from './ui';

export function OnyxEvidence() {
  return (
    <section id="onyx-proof" aria-labelledby="onyx-proof-title" className="public-proof scroll-mt-24">
      <div className="public-rail public-section grid items-start gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,6fr)] lg:gap-16">
        <div className="min-w-0">
          <Badge tone="success" dot={false}><ShieldCheck className="size-4" aria-hidden="true" /> Verified testnet run</Badge>
          <h2 id="onyx-proof-title" className="public-title mt-4">Proof from a separate Onyx order</h2>
          <p className="mt-4 max-w-[50ch] text-base leading-7 text-docket-muted">This is not the fictional order in the walkthrough. Pactora verified {verifiedActionCount} actions in a real browser QA run with two authorised test wallets. The order completed only after the acceptance at block <strong className="font-semibold text-docket-ink tabular">{closureHeight}</strong>.</p>
          <a href={onyxRealm} target="_blank" rel="noreferrer" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-sm text-sm font-medium underline underline-offset-4 hover:text-white">
            Open deployed realm <ArrowUpRight className="size-4" aria-hidden="true" />
          </a>
        </div>
        <div className="min-w-0 border-y border-docket-line">
          <h3 className="border-b border-docket-line py-3 text-sm font-medium text-docket-muted">{proofHighlights.length} of {verifiedActionCount} confirmed actions</h3>
          <ol className="divide-y divide-docket-line" aria-label="Confirmed Onyx actions">
            {proofHighlights.map((event) => (
              <li key={event.hash}>
                <details className="min-w-0">
                  <summary className="min-h-11 cursor-pointer rounded-sm py-3 text-sm font-medium hover:text-white">
                    {event.title}
                    <span className="ml-2 inline-block text-xs font-normal text-docket-muted tabular">Block {event.height}</span>
                  </summary>
                  <div className="flex min-w-0 items-center gap-3 pb-3">
                    <code className="min-w-0 break-all text-xs leading-5 text-docket-muted" translate="no">{event.hash}</code>
                    <CopyButton value={event.hash} label={`Copy ${event.title.toLowerCase()} hash`} className="size-11 shrink-0 text-docket-muted hover:bg-docket-line hover:text-docket-ink [&>svg]:text-current" />
                  </div>
                </details>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
