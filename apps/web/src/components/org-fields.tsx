import { useMemo } from 'react';
import type { Profile } from '@/lib/types';
import { currencies, timezones } from '@/lib/format';
import { Field, Input, Select } from './ui';

export type ProfileDraft = {
  name: string;
  country: string;
  businessType: string;
  currency: string;
  timezone: string;
};

export function defaultProfile(): ProfileDraft {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return {
    name: '',
    country: '',
    businessType: '',
    currency: 'USD',
    timezone: zone && timezones().includes(zone) ? zone : 'UTC'
  };
}

export function draftFromProfile(profile: Profile): ProfileDraft {
  return {
    name: profile.name,
    country: profile.country,
    businessType: profile.businessType,
    currency: profile.currency,
    timezone: profile.timezone
  };
}

export function validateProfile(draft: ProfileDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!draft.name.trim()) errors.name = 'Enter the registered business name.';
  else if (draft.name.trim().length > 160) errors.name = 'Use 160 characters or fewer.';
  if (!/^[A-Za-z]{2}$/.test(draft.country.trim())) errors.country = 'Use the two-letter country code, for example GB.';
  if (!draft.businessType.trim()) errors.businessType = 'Describe what the business does.';
  else if (draft.businessType.trim().length > 80) errors.businessType = 'Use 80 characters or fewer.';
  if (!/^[A-Z]{3}$/.test(draft.currency)) errors.currency = 'Choose the currency used on purchase orders.';
  if (!draft.timezone) errors.timezone = 'Choose the time zone used for due dates.';
  return errors;
}

export function toProfile(draft: ProfileDraft): Profile {
  return {
    name: draft.name.trim(),
    country: draft.country.trim().toUpperCase(),
    businessType: draft.businessType.trim(),
    currency: draft.currency,
    timezone: draft.timezone
  };
}

export function OrganisationFields({
  draft,
  onChange,
  errors,
  disabled = false
}: {
  draft: ProfileDraft;
  onChange: (next: ProfileDraft) => void;
  errors: Record<string, string>;
  disabled?: boolean;
}) {
  const currencyOptions = useMemo(() => currencies(), []);
  const zoneOptions = useMemo(() => timezones(), []);
  const set = (key: keyof ProfileDraft) => (value: string) => onChange({ ...draft, [key]: value });

  return (
    <div className="grid gap-4">
      <Field label="Organisation name" error={errors.name} hint="This appears on orders and invitations.">
        <Input
          value={draft.name}
          onChange={(event) => set('name')(event.target.value)}
          autoComplete="organization"
          placeholder="Northline Trading Ltd"
          maxLength={160}
          disabled={disabled}
          required
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Country" error={errors.country} hint="Two-letter code.">
          <Input
            value={draft.country}
            onChange={(event) => set('country')(event.target.value.toUpperCase().slice(0, 2))}
            autoComplete="country"
            placeholder="GB"
            maxLength={2}
            className="font-mono uppercase"
            disabled={disabled}
            required
          />
        </Field>
        <Field label="Business type" error={errors.businessType} hint="For example, wholesale distribution.">
          <Input
            value={draft.businessType}
            onChange={(event) => set('businessType')(event.target.value)}
            placeholder="Wholesale distribution"
            maxLength={80}
            disabled={disabled}
            required
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Order currency" error={errors.currency} hint="Prices and invoices use this currency.">
          <Select value={draft.currency} onChange={(event) => set('currency')(event.target.value)} disabled={disabled}>
            {currencyOptions.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Time zone" error={errors.timezone} hint="Due dates are shown in this zone.">
          <Select value={draft.timezone} onChange={(event) => set('timezone')(event.target.value)} disabled={disabled}>
            {zoneOptions.map((zone) => (
              <option key={zone} value={zone}>
                {zone.replaceAll('_', ' ')}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </div>
  );
}
