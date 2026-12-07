import { useRef, useState } from 'react';
import { errorMessage } from '@/lib/api';
import { downloadEvidence, evidenceAccept, uploadEvidence, validateEvidence } from '@/lib/order-operations';
import { FormError } from './states';
import { Button, Field, Input } from './ui';

export function useEvidenceDraft(orderId: string, orgId: string) {
  const [file, setFile] = useState<File | null>(null);
  const stored = useRef<{ file: File; id: string } | null>(null);
  return {
    file,
    setFile,
    async save() {
      if (!file) return undefined;
      if (stored.current?.file === file) return stored.current.id;
      const id = await uploadEvidence(orderId, orgId, file);
      stored.current = { file, id };
      return id;
    }
  };
}

export function EvidenceField({ label, evidence, disabled }: { label: string; evidence: ReturnType<typeof useEvidenceDraft>; disabled?: boolean }) {
  const [picker, setPicker] = useState(0);
  return (
    <div className="min-w-0">
      <Field label={label} optional hint="PDF, PNG or JPEG, up to 5 MB. The file stays in the private workspace." error={evidence.file ? validateEvidence(evidence.file) : undefined}>
        <Input key={picker} type="file" name="evidence" accept={evidenceAccept} disabled={disabled} onChange={(event) => evidence.setFile(event.target.files?.[0] ?? null)} />
      </Field>
      {evidence.file ? <Button variant="ghost" disabled={disabled} onClick={() => { setPicker((value) => value + 1); evidence.setFile(null); }}>Remove attachment</Button> : null}
    </div>
  );
}

export function EvidenceDownload({ id, label }: { id: string; label: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div className="min-w-0">
      <Button variant="secondary" loading={busy} onClick={async () => {
        setBusy(true); setError('');
        try { await downloadEvidence(id); }
        catch (failure) { setError(errorMessage(failure)); }
        finally { setBusy(false); }
      }}>{label}</Button>
      <FormError className="mt-2">{error}</FormError>
    </div>
  );
}
