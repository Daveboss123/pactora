import { useMemo } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { currencies, currencyDigits, formatMoney, lineSubtotalMinor, toMinor, toThousandths } from '@/lib/format';
import type { Terms } from '@/lib/types';
import { decimalValue } from '@/lib/order-operations';
import { Button, Field, Input, Select, Textarea } from './ui';

export type TermsLine = {
  key: string;
  sku: string;
  description: string;
  unit: string;
  quantity: string;
  unitPrice: string;
};

export type TermsDraft = { currency: string; dueDate: string; notes: string; lines: TermsLine[] };

export function emptyTermsLine(): TermsLine {
  return { key: crypto.randomUUID(), sku: '', description: '', unit: '', quantity: '', unitPrice: '' };
}

export function draftFromTerms(terms: Terms): TermsDraft {
  return {
    currency: terms.currency,
    dueDate: terms.dueDate,
    notes: terms.notes ?? '',
    lines: terms.lines.map((line) => ({
      key: crypto.randomUUID(),
      sku: line.sku,
      description: line.description,
      unit: line.unit,
      quantity: decimalValue(line.quantity, 3),
      unitPrice: decimalValue(line.unitPriceMinor, currencyDigits(terms.currency))
    }))
  };
}

export function lineNet(line: TermsLine, currency: string) {
  const quantity = toThousandths(line.quantity);
  const price = toMinor(line.unitPrice, currency);
  if (!quantity || !price) return null;
  return String(lineSubtotalMinor(quantity, price));
}

export function draftErrors(draft: TermsDraft) {
  const errors: Record<string, string> = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.dueDate)) errors.dueDate = 'Choose a due date.';
  if (!draft.lines.length) errors.lines = 'Add at least one line.';
  const seen = new Set<string>();
  draft.lines.forEach((line, index) => {
    const sku = line.sku.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(sku)) errors[`${index}.sku`] = 'Use letters, numbers, dots, dashes or underscores.';
    else if (seen.has(sku.toLowerCase())) errors[`${index}.sku`] = 'Each SKU must appear once.';
    else seen.add(sku.toLowerCase());
    if (!line.description.trim()) errors[`${index}.description`] = 'Describe the item.';
    if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,19}$/.test(line.unit.trim())) errors[`${index}.unit`] = 'For example: box, kg, case.';
    const quantity = toThousandths(line.quantity);
    if (!quantity || quantity === '0') errors[`${index}.quantity`] = 'Enter a quantity above zero.';
    if (!toMinor(line.unitPrice, draft.currency)) errors[`${index}.unitPrice`] = `Enter a price with up to ${currencyDigits(draft.currency)} decimals.`;
  });
  return errors;
}

export function termsFromDraft(draft: TermsDraft): Terms {
  return {
    currency: draft.currency,
    dueDate: draft.dueDate,
    ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}),
    lines: draft.lines.map((line) => ({
      sku: line.sku.trim(),
      description: line.description.trim(),
      unit: line.unit.trim(),
      quantity: toThousandths(line.quantity) ?? '0',
      unitPriceMinor: toMinor(line.unitPrice, draft.currency) ?? '0'
    }))
  };
}

export function TermsEditor({ draft, onChange, errors, disabled }: {
  draft: TermsDraft;
  onChange: (draft: TermsDraft) => void;
  errors: Record<string, string>;
  disabled?: boolean;
}) {
  const options = useMemo(() => currencies(), []);
  const set = (patch: Partial<TermsDraft>) => onChange({ ...draft, ...patch });
  const update = (key: string, patch: Partial<TermsLine>) =>
    set({ lines: draft.lines.map((line) => line.key === key ? { ...line, ...patch } : line) });
  const total = draft.lines.reduce((sum, line) => {
    const net = lineNet(line, draft.currency);
    return net ? sum + BigInt(net) : sum;
  }, 0n);

  return (
    <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-4">
      <legend className="sr-only">Revised terms</legend>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Currency" hint="Changes apply to every line.">
          <Select value={draft.currency} onChange={(event) => set({ currency: event.target.value })}>
            {options.map((code) => <option key={code} value={code}>{code}</option>)}
          </Select>
        </Field>
        <Field label="Due date" error={errors.dueDate}>
          <Input type="date" value={draft.dueDate} onChange={(event) => set({ dueDate: event.target.value })} />
        </Field>
        <div className="flex items-end pb-1 text-[13px] text-ink-2">
          Proposed subtotal <span className="ml-2 text-base font-semibold tabular text-ink">{formatMoney(String(total), draft.currency)}</span>
        </div>
      </div>
      <div className="flex flex-col gap-4">
        {draft.lines.map((line, index) => (
          <div key={line.key} className="rounded-md border border-line bg-surface">
            <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
              <p className="text-[12px] font-medium text-ink-3">Line {index + 1}</p>
              {draft.lines.length > 1 ? (
                <button type="button" onClick={() => set({ lines: draft.lines.filter((row) => row.key !== line.key) })}
                  className="inline-flex size-9 items-center justify-center rounded-md text-ink-3 hover:bg-danger-soft hover:text-danger"
                  aria-label={`Remove line ${index + 1}`}>
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>
            <div className="grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-6">
              <Field label="SKU" error={errors[`${index}.sku`]}><Input value={line.sku} maxLength={48} onChange={(event) => update(line.key, { sku: event.target.value })} /></Field>
              <div className="lg:col-span-2"><Field label="Description" error={errors[`${index}.description`]}><Input value={line.description} maxLength={240} onChange={(event) => update(line.key, { description: event.target.value })} /></Field></div>
              <Field label="Unit" error={errors[`${index}.unit`]}><Input value={line.unit} maxLength={20} onChange={(event) => update(line.key, { unit: event.target.value })} /></Field>
              <Field label="Quantity" error={errors[`${index}.quantity`]}><Input inputMode="decimal" className="tabular" value={line.quantity} onChange={(event) => update(line.key, { quantity: event.target.value })} /></Field>
              <Field label="Unit price" error={errors[`${index}.unitPrice`]}><Input inputMode="decimal" className="tabular" value={line.unitPrice} onChange={(event) => update(line.key, { unitPrice: event.target.value })} /></Field>
            </div>
            <div className="flex items-center justify-between border-t border-line px-3 py-2 text-xs text-ink-2">
              <span>Line total</span>
              <span className="tabular font-medium text-ink">{formatMoney(lineNet(line, draft.currency), draft.currency)}</span>
            </div>
          </div>
        ))}
      </div>
      <Button className="self-start" onClick={() => set({ lines: [...draft.lines, emptyTermsLine()] })}>
        <Plus className="size-3.5" aria-hidden="true" />
        Add line
      </Button>
      <Field label="Notes" optional hint="Delivery instructions or context both organisations should see.">
        <Textarea value={draft.notes} rows={3} maxLength={2000} onChange={(event) => set({ notes: event.target.value })} />
      </Field>
    </fieldset>
  );
}
