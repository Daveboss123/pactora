import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { createOrder, errorMessage, listRelationships } from '@/lib/api';
import { currencies, currencyDigits, formatMoney, toMinor, toThousandths } from '@/lib/format';
import type { Terms } from '@/lib/types';
import { useWorkspace } from '@/components/app-shell';
import { FormError, Notice, PageHeader, useDocumentTitle } from '@/components/states';
import { Button, Card, CardHeader, Field, Input, Select, Textarea } from '@/components/ui';
import { cn } from '@/lib/utils';

type LineDraft = {
  key: string;
  sku: string;
  description: string;
  unit: string;
  quantity: string;
  unitPrice: string;
};

type FieldErrors = Record<string, string>;

function newLine(): LineDraft {
  return {
    key: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now() + Math.random()),
    sku: '',
    description: '',
    unit: '',
    quantity: '',
    unitPrice: ''
  };
}

function defaultDueDate() {
  const date = new Date();
  date.setDate(date.getDate() + 30);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function lineNet(line: LineDraft, currency: string): string | null {
  const quantity = toThousandths(line.quantity);
  const price = toMinor(line.unitPrice, currency);
  if (!quantity || !price) return null;
  return String((BigInt(quantity) * BigInt(price) + 500n) / 1000n);
}

export function NewOrderPage() {
  useDocumentTitle('New purchase order');
  const { org } = useWorkspace();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [supplierId, setSupplierId] = useState('');
  const [currency, setCurrency] = useState(org.profile.currency);
  const [dueDate, setDueDate] = useState(defaultDueDate);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<LineDraft[]>([newLine()]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const suppliers = useQuery({
    queryKey: ['relationships', org.id, 'buyer'],
    queryFn: () => listRelationships(org.id, { limit: 100 }),
    select: (rows) => rows.filter((row) => row.side === 'buyer')
  });

  const currencyOptions = useMemo(() => currencies(), []);
  const total = useMemo(
    () =>
      lines.reduce((sum, line) => {
        const net = lineNet(line, currency);
        return net ? sum + BigInt(net) : sum;
      }, 0n),
    [lines, currency]
  );

  const updateLine = (key: string, patch: Partial<LineDraft>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));

  const validate = () => {
    const next: FieldErrors = {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) next.dueDate = 'Choose a due date.';
    if (!/^[A-Z]{3}$/.test(currency)) next.currency = 'Choose the order currency.';
    if (!lines.length) next.lines = 'Add at least one line.';

    const seen = new Set<string>();
    lines.forEach((line, index) => {
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(line.sku.trim())) {
        next[`${index}.sku`] = 'Use letters, numbers, dots, dashes or underscores.';
      } else if (seen.has(line.sku.trim().toLowerCase())) {
        next[`${index}.sku`] = 'Each SKU must appear once.';
      } else {
        seen.add(line.sku.trim().toLowerCase());
      }
      if (!line.description.trim()) next[`${index}.description`] = 'Describe the item.';
      if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,19}$/.test(line.unit.trim())) next[`${index}.unit`] = 'For example: box, kg, case.';
      if (!toThousandths(line.quantity) || toThousandths(line.quantity) === '0') next[`${index}.quantity`] = 'Enter a quantity above zero.';
      if (!toMinor(line.unitPrice, currency)) next[`${index}.unitPrice`] = `Enter a price with up to ${currencyDigits(currency)} decimals.`;
    });
    return next;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next = validate();
    setErrors(next);
    setError('');
    if (Object.keys(next).length) {
      const first = Object.keys(next)[0];
      const field = document.querySelector<HTMLElement>(`[data-field="${first}"] input, [data-field="${first}"] select, [data-field="${first}"] textarea`);
      field?.focus();
      return;
    }

    const terms: Terms = {
      currency,
      dueDate,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      lines: lines.map((line) => ({
        sku: line.sku.trim(),
        description: line.description.trim(),
        unit: line.unit.trim(),
        quantity: toThousandths(line.quantity) ?? '0',
        unitPriceMinor: toMinor(line.unitPrice, currency) ?? '0'
      }))
    };

    setBusy(true);
    try {
      const created = await createOrder({ orgId: org.id, supplierId: supplierId || null, terms });
      await queryClient.invalidateQueries({ queryKey: ['orders', org.id] });
      await queryClient.invalidateQueries({ queryKey: ['work-queue', org.id] });
      navigate(`/app/orders/${created.id}`, { replace: true });
    } catch (createError) {
      setError(errorMessage(createError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link to="/app/orders" className="-mt-2 mb-1 inline-flex items-center gap-1.5 rounded py-2 text-[12.5px] font-medium text-ink-2 hover:text-ink">
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          Purchase orders
        </Link>
        <PageHeader
          title="New purchase order"
          description="Draft the terms your organisation wants to propose. Saving keeps the draft private to the buyer organisation."
        />
      </div>

      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <FormError>{error}</FormError>

        <Card>
          <CardHeader title="Order details" description="This information appears on the shared record once the supplier is invited." />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field
              label="Supplier"
              optional
              hint={
                suppliers.isPending
                  ? 'Loading supplier relationships…'
                  : suppliers.data?.length
                    ? 'Choosing a supplier links the draft to an existing relationship.'
                    : 'No supplier relationship exists yet. The draft stays private to your organisation.'
              }
            >
              <Select value={supplierId} onChange={(event) => setSupplierId(event.target.value)} disabled={suppliers.isPending}>
                <option value="">Choose later</option>
                {(suppliers.data ?? []).map((row) => (
                  <option key={row.supplier_id} value={row.supplier_id}>
                    {row.counterparty.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Currency" error={errors.currency} hint="All line prices use this currency.">
              <Select value={currency} onChange={(event) => setCurrency(event.target.value)}>
                {currencyOptions.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Due date" error={errors.dueDate}>
              <Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Notes" optional hint="Delivery instructions or context both organisations should see.">
                <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} maxLength={2000} />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Notice tone="neutral">
                Saving a draft does not notify the supplier or record anything on-chain. Sharing the terms and signing the order come
                after the draft is reviewed.
              </Notice>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Line items"
            description="Quantities use up to three decimals. Prices are entered in the order currency."
            actions={
              <Button size="sm" variant="secondary" onClick={() => setLines((current) => [...current, newLine()])}>
                <Plus className="size-3.5" aria-hidden="true" />
                Add line
              </Button>
            }
          />
          <div className="divide-y divide-line">
            {lines.map((line, index) => {
              const net = lineNet(line, currency);
              return (
                <div key={line.key} className="p-4 sm:p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-[12px] font-medium text-ink-3">Line {index + 1}</p>
                    {lines.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => setLines((current) => current.filter((candidate) => candidate.key !== line.key))}
                        className="inline-flex size-8 items-center justify-center rounded-md text-ink-3 hover:bg-danger-soft hover:text-danger"
                        aria-label={`Remove line ${index + 1}`}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                  <div className="grid gap-3 md:grid-cols-12">
                    <div className="md:col-span-2" data-field={`${index}.sku`}>
                      <Field label="SKU" error={errors[`${index}.sku`]}>
                        <Input value={line.sku} onChange={(event) => updateLine(line.key, { sku: event.target.value })} placeholder="SKU-104" />
                      </Field>
                    </div>
                    <div className="md:col-span-4" data-field={`${index}.description`}>
                      <Field label="Description" error={errors[`${index}.description`]}>
                        <Input
                          value={line.description}
                          onChange={(event) => updateLine(line.key, { description: event.target.value })}
                          placeholder="Cotton canvas roll"
                          maxLength={240}
                        />
                      </Field>
                    </div>
                    <div className="md:col-span-2" data-field={`${index}.unit`}>
                      <Field label="Unit" error={errors[`${index}.unit`]}>
                        <Input value={line.unit} onChange={(event) => updateLine(line.key, { unit: event.target.value })} placeholder="roll" />
                      </Field>
                    </div>
                    <div className="md:col-span-2" data-field={`${index}.quantity`}>
                      <Field label="Quantity" error={errors[`${index}.quantity`]}>
                        <Input
                          inputMode="decimal"
                          value={line.quantity}
                          onChange={(event) => updateLine(line.key, { quantity: event.target.value })}
                          placeholder="12"
                          className="text-right"
                        />
                      </Field>
                    </div>
                    <div className="md:col-span-2" data-field={`${index}.unitPrice`}>
                      <Field label="Unit price" error={errors[`${index}.unitPrice`]}>
                        <Input
                          inputMode="decimal"
                          value={line.unitPrice}
                          onChange={(event) => updateLine(line.key, { unitPrice: event.target.value })}
                          placeholder={currency === 'JPY' ? '1200' : '24.50'}
                          className="text-right"
                        />
                      </Field>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-end gap-3 text-[12.5px]">
                    <span className="text-ink-3">Line total</span>
                    <span className={cn('font-medium tabular', net ? 'text-ink' : 'text-ink-3')}>
                      {net ? formatMoney(net, currency) : '—'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <dl className="flex items-baseline gap-3">
            <dt className="text-[13px] text-ink-2">Order subtotal</dt>
            <dd className="text-lg font-semibold tabular text-ink">{formatMoney(String(total), currency)}</dd>
            <dd className="text-[12px] text-ink-3">
              {lines.length} {lines.length === 1 ? 'line' : 'lines'}
            </dd>
          </dl>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link
              to="/app/orders"
              className="inline-flex h-11 items-center justify-center rounded-md border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-2 sm:h-9"
            >
              Cancel
            </Link>
            <Button type="submit" variant="primary" loading={busy} className="sm:min-w-[150px]">
              Save draft
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
