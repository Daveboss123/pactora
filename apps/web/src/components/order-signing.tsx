import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { chainRegistered, signingActions } from '@/lib/signing';
import type { OrderAction } from '@/lib/signing';
import type { Me, OrderDetail, Organization, Terms } from '@/lib/types';
import { SigningWalletField, useOrganisationSigningWallet, usePrepareSigning } from './prepare-signing';
import { FormError } from './states';
import { draftErrors, draftFromTerms, TermsEditor, termsFromDraft } from './terms-editor';
import type { TermsDraft } from './terms-editor';
import { Button, Card, CardHeader, Field, Select, Textarea } from './ui';

type Decision = 'create' | 'accept' | 'decline' | 'cancel_offer' | 'accept_amendment' | 'reject_amendment' | 'close_accept' | 'close_reject' | 'cancel_accept' | 'cancel_reject';
type Panel = 'amend' | 'close' | 'cancel';

function authority(order: OrderDetail, org: Organization) {
  const manager = org.role === 'owner' || org.role === 'admin';
  const buying = order.buyerId === org.id;
  return {
    buyer: buying && (manager || org.role === 'purchasing'),
    supplier: order.supplierId === org.id && (manager || org.role === 'supplier_admin' || org.role === 'supplier_operator')
  };
}

function decisions(order: OrderDetail, org: Organization): Decision[] {
  const { buyer, supplier } = authority(order, org);
  if (!buyer && !supplier) return [];
  if (order.pendingTerms) return order.pendingTerms.org_id === org.id ? [] : ['accept_amendment', 'reject_amendment'];
  if (order.terminal) {
    if (order.terminal.org_id === org.id) return [];
    if (order.terminal.operation === 'close_propose') return ['close_accept', 'close_reject'];
    if (order.terminal.operation === 'cancel_propose') return ['cancel_accept', 'cancel_reject'];
    return [];
  }
  if (order.agreement === 'DRAFT' && buyer) return ['create'];
  if (order.agreement === 'PENDING_SUPPLIER') return supplier ? ['accept', 'decline'] : ['cancel_offer'];
  return [];
}

export function OrderSigning({ order, org, me }: { order: OrderDetail; org: Organization; me: Me }) {
  const actions = decisions(order, org);
  const wallet = useOrganisationSigningWallet(me.wallets, org);
  const request = usePrepareSigning();
  const [panel, setPanel] = useState<Panel | null>(null);
  const { buyer, supplier } = authority(order, org);
  const party = buyer || supplier;
  const open = !order.pendingTerms && !order.terminal && (order.agreement === 'ACCEPTED' || order.agreement === 'PENDING_SUPPLIER');
  const canAmend = party && open && order.fulfillment === 'NOT_STARTED';
  const canClose = party && order.agreement === 'ACCEPTED' && !order.pendingTerms && !order.terminal;
  const canCancel = party && order.agreement === 'ACCEPTED' && !order.pendingTerms && !order.terminal && order.fulfillment === 'NOT_STARTED';
  const settings = !wallet.address || !chainRegistered(org);
  const missingSupplier = order.agreement === 'DRAFT' && !order.supplierId;
  if ((!actions.length && !canAmend && !canClose && !canCancel) || org.sync_conflict || order.syncConflict) return null;

  const prepare = (input: OrderAction) => request.prepare({
    scope: 'order', orderId: order.id, input: { ...input, orgId: org.id, wallet: wallet.address, revision: order.revision }
  });
  const toggle = (next: Panel) => setPanel(panel === next ? null : next);

  return (
    <Card>
      <CardHeader
        title="Order actions"
        description="Review the request before opening Adena. The order changes only after Pactora confirms the signed action."
      />
      <div className="flex flex-col gap-4 p-5">
        <FormError>{request.error}</FormError>
        {missingSupplier ? <p className="text-sm text-ink-2">The supplier must claim an invitation before you can share this draft.</p> : settings ? (
          <p className="text-sm text-ink-2">{wallet.address ? 'Register the organisation' : 'Link a wallet'} in{' '}
            <Link to="/app/settings" className="font-medium text-primary hover:text-primary-strong">Settings</Link> to sign this action.
          </p>
        ) : (
          <>
            <div className="max-w-sm"><SigningWalletField {...wallet} disabled={request.busy} /></div>
            {actions.length ? <div className="flex flex-wrap gap-2">
              {actions.map((kind, index) => (
                <Button key={kind} variant={['decline', 'cancel_offer', 'reject_amendment', 'close_reject', 'cancel_reject'].includes(kind) ? 'danger' : index === 0 ? 'primary' : 'secondary'}
                  disabled={request.busy} onClick={() => void prepare({ kind })}>Review {signingActions[kind].label.toLowerCase()}</Button>
              ))}
            </div> : null}
            {canAmend || canClose || canCancel ? <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              {canAmend ? <Button aria-expanded={panel === 'amend'} disabled={request.busy} onClick={() => toggle('amend')}>{panel === 'amend' ? 'Close amendment form' : 'Propose amendment'}</Button> : null}
              {canClose ? <Button variant={order.fulfillment === 'RECEIVED' && panel !== 'close' ? 'primary' : 'secondary'} aria-expanded={panel === 'close'} disabled={request.busy} onClick={() => toggle('close')}>{panel === 'close' ? 'Close closure form' : 'Propose closure'}</Button> : null}
              {canCancel ? <Button aria-expanded={panel === 'cancel'} disabled={request.busy} onClick={() => toggle('cancel')}>{panel === 'cancel' ? 'Close cancellation form' : 'Propose cancellation'}</Button> : null}
            </div> : null}
            {panel === 'amend' && order.terms ? <AmendmentForm terms={order.terms.body} busy={request.busy} onCancel={() => setPanel(null)} onSubmit={(terms) => void prepare({ kind: 'amend', terms })} /> : null}
            {panel === 'close' ? <ClosureForm busy={request.busy} onCancel={() => setPanel(null)} onSubmit={(extent, explanation) => void prepare({ kind: 'close_propose', extent, explanation })} /> : null}
            {panel === 'cancel' ? <CancellationForm busy={request.busy} onCancel={() => setPanel(null)} onSubmit={(explanation) => void prepare({ kind: 'cancel_propose', explanation })} /> : null}
            {request.busy ? <p role="status" className="text-sm text-ink-2">Preparing signing review…</p> : null}
          </>
        )}
      </div>
    </Card>
  );
}

function AmendmentForm({ terms, busy, onSubmit, onCancel }: {
  terms: Terms; busy: boolean; onSubmit: (terms: Terms) => void; onCancel: () => void;
}) {
  const [draft, setDraft] = useState<TermsDraft>(() => draftFromTerms(terms));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = draftErrors(draft);
    setErrors(next);
    if (Object.keys(next).length) return;
    onSubmit(termsFromDraft(draft));
  };
  return (
    <form onSubmit={submit} className="flex min-w-0 flex-col gap-4 rounded-md border border-line bg-canvas p-4">
      <div>
        <h3 className="text-sm font-semibold text-ink">Revised terms</h3>
        <p className="mt-1 text-[13px] text-ink-2">The other party must accept this version before it replaces the current terms. Amendments are not possible after goods are received.</p>
      </div>
      <TermsEditor draft={draft} onChange={setDraft} errors={errors} disabled={busy} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" loading={busy}>Review amendment for signing</Button>
        <Button variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

function ClosureForm({ busy, onSubmit, onCancel }: {
  busy: boolean; onSubmit: (extent: 'complete' | 'waive', explanation: string) => void; onCancel: () => void;
}) {
  const [extent, setExtent] = useState<'complete' | 'waive'>('complete');
  const [explanation, setExplanation] = useState('');
  const [error, setError] = useState('');
  return (
    <form className="flex min-w-0 flex-col gap-4 rounded-md border border-line bg-canvas p-4" onSubmit={(event) => {
      event.preventDefault();
      if (!explanation.trim()) { setError('Explain why the order is ready to close.'); return; }
      setError('');
      onSubmit(extent, explanation.trim());
    }}>
      <div>
        <h3 className="text-sm font-semibold text-ink">Propose closure</h3>
        <p className="mt-1 text-[13px] text-ink-2">Closure needs every recorded receipt acknowledged, a reviewed invoice check with no open issues, and the other party’s signed acceptance.</p>
      </div>
      <FormError>{error}</FormError>
      <div className="flex flex-wrap gap-x-4 text-[13px] font-medium text-primary">
        <Link to="#deliveries" className="inline-flex min-h-11 items-center hover:text-primary-strong">Review deliveries</Link>
        <Link to="#issues" className="inline-flex min-h-11 items-center hover:text-primary-strong">Review issues</Link>
        <Link to="#invoices" className="inline-flex min-h-11 items-center hover:text-primary-strong">Review invoice checks</Link>
      </div>
      <Field label="Remaining quantities" hint="Choose Everything ordered was received only if all agreed items were accepted.">
        <Select value={extent} onChange={(event) => setExtent(event.target.value as 'complete' | 'waive')}>
          <option value="complete">Everything ordered was received</option>
          <option value="waive">Close with a shortfall</option>
        </Select>
      </Field>
      {extent === 'waive' ? <p className="text-[13px] text-ink-2">The shortfall is recorded in this proposal and both sides accept it on signing.</p> : null}
      <Field label="Explanation">
        <Textarea value={explanation} rows={3} maxLength={1200} onChange={(event) => setExplanation(event.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" loading={busy}>Review closure for signing</Button>
        <Button variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

function CancellationForm({ busy, onSubmit, onCancel }: {
  busy: boolean; onSubmit: (explanation: string) => void; onCancel: () => void;
}) {
  const [explanation, setExplanation] = useState('');
  const [error, setError] = useState('');
  return (
    <form className="flex min-w-0 flex-col gap-4 rounded-md border border-line bg-canvas p-4" onSubmit={(event) => {
      event.preventDefault();
      if (!explanation.trim()) { setError('Explain why the order should be cancelled.'); return; }
      setError('');
      onSubmit(explanation.trim());
    }}>
      <div>
        <h3 className="text-sm font-semibold text-ink">Propose cancellation</h3>
        <p className="mt-1 text-[13px] text-ink-2">Cancellation is only possible before any goods, invoices or open issues are recorded. The other party must accept it before the order closes.</p>
      </div>
      <FormError>{error}</FormError>
      <Field label="Explanation">
        <Textarea value={explanation} rows={3} maxLength={1200} onChange={(event) => setExplanation(event.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="danger" loading={busy}>Review cancellation for signing</Button>
        <Button variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
