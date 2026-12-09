import { ArrowUpRight, ShieldCheck } from 'lucide-react';
import { closureHeight, onyxRealm, proofHighlights, verifiedActionCount } from '@/lib/onyx-proof';
import { Badge, CopyButton } from './ui';

export function OnyxEvidence() {
  return (
    <section id="onyx-proof" aria-labelledby="onyx-proof-title" className="scroll-mt-24 border-y border-line bg-surface">
      <div className="mx-auto grid w-full max-w-[1120px] items-start gap-8 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)]">
        <div className="min-w-0">
          <Badge tone="success"><ShieldCheck className="size-3.5" aria-hidden="true" /> Verified testnet run</Badge>
          <h2 id="onyx-proof-title" className="mt-4 text-[clamp(24px,3.6vw,36px)] leading-[1.12] font-semibold tracking-[-0.03em] text-ink">Proof from a separate Onyx order</h2>
          <p className="mt-3 max-w-[50ch] text-sm leading-6 text-ink-2">This is not the fictional order in the walkthrough. Pactora verified {verifiedActionCount} actions in a real browser QA run with two authorised test wallets. The order completed only after the acceptance at block <strong className="font-semibold text-ink tabular">{closureHeight}</strong>.</p>
          <a href={onyxRealm} target="_blank" rel="noreferrer" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-md border border-line px-3.5 text-[13px] font-medium text-primary hover:bg-surface-2">
            Open deployed realm <ArrowUpRight className="size-4" aria-hidden="true" />
          </a>
        </div>
        <ol className="min-w-0 divide-y divide-line rounded-lg border border-line bg-canvas px-4 sm:px-5" aria-label="Confirmed Onyx actions">
          <li className="py-3 text-xs font-medium tracking-wide text-ink-3 uppercase">5 of {verifiedActionCount} confirmed actions</li>
          {proofHighlights.map((event) => (
            <li key={event.hash}>
              <details className="min-w-0">
                <summary className="min-h-11 cursor-pointer rounded-md py-3 text-[13px] text-ink">
                  <span className="font-medium">{event.title}</span>
                  <span className="ml-2 text-xs text-ink-2 tabular">Block {event.height}</span>
                </summary>
                <div className="flex min-w-0 items-center gap-2 pb-3">
                  <code className="min-w-0 break-all text-xs leading-5 text-ink-2" translate="no">{event.hash}</code>
                  <CopyButton value={event.hash} label={`Copy ${event.title.toLowerCase()} hash`} className="size-11 shrink-0 sm:size-8" />
                </div>
              </details>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
