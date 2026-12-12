import { useState, type ChangeEvent } from 'react';
import {
  Award,
  ExternalLink,
  Eye,
  FileText,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { uploadMediaFile } from '../services/apiClient';
import type { PeerCertificate } from '../utils/phase2';

interface CertificatesSectionProps {
  certificates: readonly PeerCertificate[];
  editable: boolean;
  ownerName: string;
  onUpdate?: (next: PeerCertificate[]) => Promise<void> | void;
  embedded?: boolean;
}

const ACCEPTED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function normalizeOptionalCredentialUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const hasScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function titleFromFilename(name: string): string {
  return name
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

export function CertificatesSection({
  certificates,
  editable,
  ownerName,
  onUpdate,
  embedded = false,
}: CertificatesSectionProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [issuer, setIssuer] = useState('');
  const [issuedDate, setIssuedDate] = useState('');
  const [credentialUrl, setCredentialUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewCert, setPreviewCert] = useState<PeerCertificate | null>(null);

  const resetForm = () => {
    setSelectedFile(null);
    setTitle('');
    setIssuer('');
    setIssuedDate('');
    setCredentialUrl('');
    setError(null);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!ACCEPTED_MIME_TYPES.has(file.type)) {
      setError('Unsupported file type. Upload a PDF, PNG, JPEG, WebP, or GIF certificate.');
      event.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Certificate file exceeds the 5 MB limit.');
      event.target.value = '';
      return;
    }
    setError(null);
    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(titleFromFilename(file.name));
    }
    event.target.value = '';
  };

  const handleSaveCertificate = async () => {
    if (!onUpdate) return;
    if (!selectedFile) {
      setError('Please select a certificate file (PDF or image).');
      return;
    }
    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) {
      setError('Please enter a certificate title (at least 2 characters).');
      return;
    }
    const cleanCredUrl = normalizeOptionalCredentialUrl(credentialUrl);
    if (cleanCredUrl === null) {
      setError('Enter a valid verification link starting with https:// or leave it blank.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const uploaded = await uploadMediaFile(selectedFile, 'certificate');
      const nextCert: PeerCertificate = {
        id: `cert-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: cleanTitle,
        issuer: issuer.trim(),
        issuedDate: issuedDate.trim(),
        credentialUrl: cleanCredUrl || undefined,
        fileUrl: uploaded.url,
        fileName: uploaded.name,
        mimeType: uploaded.mimeType,
      };
      await onUpdate([nextCert, ...certificates]);
      resetForm();
      setFormOpen(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not upload certificate. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (id: string) => {
    if (!onUpdate || removingId) return;
    setRemovingId(id);
    setError(null);
    try {
      await onUpdate(certificates.filter((item) => item.id !== id));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not remove certificate.'
      );
    } finally {
      setRemovingId(null);
    }
  };

  const containerClass = embedded
    ? 'rounded-2xl border border-white/10 bg-[#071022]/85 p-6'
    : 'rounded-2xl border border-white/10 bg-[#071022]/85 p-6';

  return (
    <section className={containerClass} aria-label="Certificates and credentials">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Award className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-white">
            Certificates & credentials
          </h2>
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono-num text-[11px] text-[#7DD3FC]">
            {certificates.length}
          </span>
        </div>

        {editable && onUpdate && (
          <button
            type="button"
            onClick={() => {
              if (formOpen) {
                setFormOpen(false);
                resetForm();
              } else {
                setFormOpen(true);
              }
            }}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#00D9FF]/45 bg-[#00D9FF]/12 px-3.5 text-xs font-semibold text-[#7DD3FC] hover:border-[#00D9FF] hover:text-white cursor-pointer"
          >
            {formOpen ? (
              <>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cancel</span>
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Upload certificate</span>
              </>
            )}
          </button>
        )}
      </div>

      {editable && formOpen && (
        <div className="mt-4 rounded-xl border border-[#00D9FF]/30 bg-[#030712]/80 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-white">
                Add a certificate or course credential
              </p>
              <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                Accepted formats: PDF, PNG, JPEG, WebP, GIF (max 5 MB).
              </p>
            </div>
            <label className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 text-xs font-semibold text-white hover:border-[#00D9FF]/60 cursor-pointer">
              <Upload className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
              <span>{selectedFile ? 'Change file' : 'Choose certificate file'}</span>
              <input
                type="file"
                accept=".pdf,image/jpeg,image/png,image/webp,image/gif"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          {selectedFile && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-[#00D9FF]/25 bg-[#00D9FF]/8 px-3 py-2 text-xs">
              <div className="flex items-center gap-2 truncate text-[#E2E8F0]">
                <FileText className="h-4 w-4 shrink-0 text-[#00D9FF]" aria-hidden="true" />
                <span className="truncate font-medium">{selectedFile.name}</span>
              </div>
              <span className="shrink-0 font-mono-num text-[11px] text-[#7DD3FC]">
                {(selectedFile.size / 1024).toFixed(0)} KB
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="certificate-title-input"
                className="block text-[11px] font-medium text-[#CBD5E1]"
              >
                Certificate title *
              </label>
              <input
                id="certificate-title-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Meta Front-End Developer"
                className="mt-1 block min-h-[40px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="certificate-issuer-input"
                className="block text-[11px] font-medium text-[#CBD5E1]"
              >
                Issuing organization
              </label>
              <input
                id="certificate-issuer-input"
                type="text"
                value={issuer}
                onChange={(e) => setIssuer(e.target.value)}
                placeholder="e.g. Coursera · AWS · Google"
                className="mt-1 block min-h-[40px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="certificate-date-input"
                className="block text-[11px] font-medium text-[#CBD5E1]"
              >
                Issue date
              </label>
              <input
                id="certificate-date-input"
                type="text"
                value={issuedDate}
                onChange={(e) => setIssuedDate(e.target.value)}
                placeholder="e.g. Dec 2026"
                className="mt-1 block min-h-[40px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="certificate-url-input"
                className="block text-[11px] font-medium text-[#CBD5E1]"
              >
                Verification URL (optional)
              </label>
              <input
                id="certificate-url-input"
                type="url"
                value={credentialUrl}
                onChange={(e) => setCredentialUrl(e.target.value)}
                placeholder="https://verify.example.com/..."
                className="mt-1 block min-h-[40px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-rose-300">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={handleSaveCertificate}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#00D9FF] px-4 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] disabled:opacity-60 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{submitting ? 'Uploading…' : 'Save certificate'}</span>
            </button>
          </div>
        </div>
      )}

      {!formOpen && error && (
        <p role="alert" className="mt-3 text-xs font-medium text-rose-300">
          {error}
        </p>
      )}

      {certificates.length === 0 ? (
        <p className="mt-3 text-sm text-[#94A3B8]">
          {editable
            ? 'No certificates uploaded yet. Add course completions, hackathon awards, or skill credentials to showcase on your profile.'
            : `${ownerName} has not uploaded any certificates yet.`}
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {certificates.map((cert) => {
            const isPdf = cert.mimeType === 'application/pdf' || cert.fileUrl.toLowerCase().endsWith('.pdf');
            return (
              <article
                key={cert.id}
                className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#030712]/70"
              >
                <button
                  type="button"
                  onClick={() => setPreviewCert(cert)}
                  aria-label={`Preview ${cert.title}`}
                  className="group relative flex aspect-[16/9] w-full items-center justify-center overflow-hidden bg-[#020617] text-left cursor-pointer"
                >
                  {isPdf ? (
                    <div className="flex flex-col items-center gap-2 text-[#7DD3FC]">
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#00D9FF]/30 bg-[#00D9FF]/10">
                        <FileText className="h-6 w-6 text-[#00D9FF]" aria-hidden="true" />
                      </div>
                      <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono-num text-[10px] uppercase tracking-[0.14em] text-[#E2E8F0]">
                        PDF Document
                      </span>
                    </div>
                  ) : (
                    <img
                      src={cert.fileUrl}
                      alt={cert.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  )}
                  <span className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-lg bg-[#020612]/85 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                    <Eye className="h-3 w-3 text-[#00D9FF]" aria-hidden="true" />
                    <span>Preview</span>
                  </span>
                </button>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-white">
                      {cert.title}
                    </h3>
                    {(cert.issuer || cert.issuedDate) && (
                      <p className="mt-1 text-xs text-[#94A3B8]">
                        {[cert.issuer, cert.issuedDate].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-2.5 text-[11px]">
                    <div className="flex flex-wrap items-center gap-3 font-medium text-[#7DD3FC]">
                      <a
                        href={cert.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        <span>Open file</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                      {cert.credentialUrl && (
                        <a
                          href={cert.credentialUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#00D9FF] hover:text-white"
                        >
                          <span>Verify</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>

                    {editable && onUpdate && (
                      <button
                        type="button"
                        disabled={removingId === cert.id}
                        onClick={() => handleRemove(cert.id)}
                        aria-label={`Remove ${cert.title}`}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/15 hover:text-rose-200 disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>{removingId === cert.id ? 'Removing…' : 'Remove'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {previewCert && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cert-preview-title"
        >
          <div
            className="fixed inset-0 bg-[#02050D]/85 backdrop-blur-sm"
            onClick={() => setPreviewCert(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#071022] shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
              <div className="min-w-0">
                <h3
                  id="cert-preview-title"
                  className="truncate font-display text-sm font-semibold text-white"
                >
                  {previewCert.title}
                </h3>
                {(previewCert.issuer || previewCert.issuedDate) && (
                  <p className="truncate text-[11px] text-[#94A3B8]">
                    {[previewCert.issuer, previewCert.issuedDate].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewCert.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-3 text-xs font-medium text-[#7DD3FC] hover:text-white"
                >
                  <span>Open tab</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewCert(null)}
                  aria-label="Close certificate preview"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-[#030712] p-4 flex items-center justify-center">
              {previewCert.mimeType === 'application/pdf' ||
              previewCert.fileUrl.toLowerCase().endsWith('.pdf') ? (
                <iframe
                  src={previewCert.fileUrl}
                  title={previewCert.title}
                  className="h-[70vh] w-full rounded-xl border border-white/10 bg-white"
                />
              ) : (
                <img
                  src={previewCert.fileUrl}
                  alt={previewCert.title}
                  className="max-h-[72vh] w-auto rounded-xl object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
