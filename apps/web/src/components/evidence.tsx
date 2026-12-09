import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '@/lib/api';
import { downloadEvidence, evidenceAccept, loadEvidencePreview, uploadEvidence, validateEvidence } from '@/lib/order-operations';
import { FormError } from './states';
import { Button, Dialog, Field, Input } from './ui';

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

type Preview = { url: string; mime: string; filename: string };

export function EvidenceDownload({ id, label = 'Download', filename }: { id: string; label?: string; filename?: string }) {
  const [busy, setBusy] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const opener = useRef<HTMLButtonElement | null>(null);
  const request = useRef<AbortController | null>(null);
  const fileLabel = filename ?? label.replace(/^Download /, '');

  useEffect(() => () => request.current?.abort(), [id]);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview.url);
  }, [preview]);

  return (
    <div className="flex min-w-0 flex-wrap items-start gap-2">
      <Button
        variant="secondary"
        size="sm"
        loading={busy}
        aria-label={filename ? `Download ${filename}` : undefined}
        onClick={async () => {
          setBusy(true); setError('');
          try { await downloadEvidence(id); }
          catch (failure) { setError(errorMessage(failure)); }
          finally { setBusy(false); }
        }}
      >{label}</Button>
      <Button
        variant="ghost"
        size="sm"
        loading={previewing}
        aria-label={`Preview ${fileLabel}`}
        onClick={async (event) => {
          opener.current = event.currentTarget;
          const controller = new AbortController();
          request.current = controller;
          setPreviewing(true); setError('');
          try {
            const { blob, mime, filename } = await loadEvidencePreview(id, controller.signal);
            if (!controller.signal.aborted) setPreview({ mime, filename, url: URL.createObjectURL(blob) });
          } catch (failure) {
            if (!controller.signal.aborted) setError(errorMessage(failure));
          } finally {
            if (!controller.signal.aborted) setPreviewing(false);
          }
        }}
      >Preview</Button>
      <FormError className="w-full">{error}</FormError>
      <Dialog
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        returnFocusTo={opener.current}
        title={preview ? preview.filename : 'Evidence preview'}
        description="Opening this private file does not change who can access it."
      >
        {preview && preview.mime === 'application/pdf' ? (
          <iframe src={preview.url} title={`Preview of ${preview.filename}`} className="h-[65vh] w-full rounded-md border border-line bg-surface-2" />
        ) : preview ? (
          <img src={preview.url} alt={`Preview of ${preview.filename}`} className="mx-auto max-h-[65vh] w-auto rounded-md border border-line" />
        ) : null}
      </Dialog>
    </div>
  );
}
