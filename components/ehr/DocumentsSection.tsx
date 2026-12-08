"use client";

import { useRef, useState } from "react";
import useSWR from "swr";
import { FileImage, FileText, Upload } from "lucide-react";
import { toast } from "sonner";
import ConfirmModal from "@/components/ConfirmModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError, fetcher } from "@/lib/hooks/fetcher";
import { formatDay } from "@/lib/utils/time";
import { DOCUMENT_MAX_BYTES } from "@/lib/constants";

const MAX_MB = DOCUMENT_MAX_BYTES / (1024 * 1024);

/*
 * A patient's documents (lab results, scans, referrals...). Files go to
 * secure storage through /api/ehr/documents; the server checks type, size
 * and who may upload or delete. The checks here only save a wasted upload.
 */

type Doc = {
  _id: string;
  fileName: string;
  fileType: string;
  fileUrl: string;
  fileSize: number;
  mimeType: string;
  description?: string;
  createdAt: string;
};

const FILE_TYPES = [
  { value: "lab_result", label: "Lab result" },
  { value: "scan", label: "Scan or imaging" },
  { value: "referral", label: "Referral" },
  { value: "prescription", label: "Prescription" },
  { value: "other", label: "Other" },
];
const ALLOWED = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function DocumentsSection({
  patientId,
  canUpload,
  appointmentId,
}: {
  patientId: string;
  /** Patients and doctors may upload; admins only read. */
  canUpload: boolean;
  appointmentId?: string;
}) {
  const url = patientId ? `/api/ehr/documents?patientId=${patientId}` : "/api/ehr/documents";
  const { data, error, mutate } = useSWR<{ documents: Doc[] }>(url, fetcher);
  const [fileType, setFileType] = useState("lab_result");
  const [description, setDescription] = useState("");
  const [uploading, setUploading] = useState(false);
  const [toDelete, setToDelete] = useState<Doc | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const documents = data?.documents ?? [];

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reset = () => {
      if (fileInput.current) fileInput.current.value = "";
    };
    if (!ALLOWED.includes(file.type)) {
      toast.error("Only PDF, JPG, PNG and WEBP files can be uploaded.");
      return reset();
    }
    if (file.size > DOCUMENT_MAX_BYTES) {
      toast.error(`The file must be under ${MAX_MB} MB.`);
      return reset();
    }

    const form = new FormData();
    form.append("file", file);
    form.append("patientId", patientId);
    form.append("fileType", fileType);
    if (description.trim()) form.append("description", description.trim());
    if (appointmentId) form.append("appointmentId", appointmentId);

    setUploading(true);
    try {
      await api("/api/ehr/documents", { method: "POST", body: form });
      toast.success(`${file.name} uploaded`);
      setDescription("");
      mutate();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Upload failed. Please try again.");
    } finally {
      setUploading(false);
      reset();
    }
  }

  async function remove(doc: Doc) {
    setToDelete(null);
    try {
      await api(`/api/ehr/documents/${doc._id}`, { method: "DELETE" });
      mutate({ documents: documents.filter((d) => d._id !== doc._id) }, { revalidate: false });
      toast.success(`${doc.fileName} deleted`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not delete the file. Please try again.");
    }
  }

  return (
    <div className="space-y-4">
      {canUpload && (
        <div className="rounded-lg border border-dashed border-border p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="doc-type">Type</Label>
              <Select value={fileType} onValueChange={setFileType}>
                <SelectTrigger id="doc-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FILE_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="doc-description">
                Description <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="doc-description"
                value={description}
                maxLength={200}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="For example: blood test results"
              />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <input
              ref={fileInput}
              id="doc-file"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              onChange={upload}
              disabled={uploading}
              className="sr-only"
            />
            <Button asChild variant="outline" disabled={uploading}>
              <label htmlFor="doc-file" className="cursor-pointer">
                <Upload /> {uploading ? "Uploading…" : "Choose a file"}
              </label>
            </Button>
            <p className="text-xs text-muted-foreground">PDF, JPG, PNG or WEBP, up to {MAX_MB} MB</p>
          </div>
        </div>
      )}

      {error && !data ? (
        <p className="text-sm text-error-text">{error.message}</p>
      ) : !data ? (
        <div className="space-y-2" aria-busy="true" aria-label="Loading documents">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : documents.length === 0 ? (
        <p className="text-sm text-muted-foreground">No documents yet.</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {documents.map((doc) => {
            const Icon = doc.mimeType.startsWith("image") ? FileImage : FileText;
            return (
              <li key={doc._id} className="flex items-center gap-3 px-4 py-3">
                <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{doc.fileName}</p>
                  <p className="text-xs text-muted-foreground">
                    {FILE_TYPES.find((t) => t.value === doc.fileType)?.label ?? doc.fileType} · {fileSize(doc.fileSize)} ·{" "}
                    {formatDay(doc.createdAt)}
                    {doc.description && ` · ${doc.description}`}
                  </p>
                </div>
                <Button asChild variant="ghost" size="sm">
                  <a href={doc.fileUrl} target="_blank" rel="noopener noreferrer">
                    View
                  </a>
                </Button>
                {canUpload && (
                  <Button variant="ghost" size="sm" className="text-error-text" onClick={() => setToDelete(doc)}>
                    Delete
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {toDelete && (
        <ConfirmModal
          title="Delete this document?"
          message={`${toDelete.fileName} will be removed for good.`}
          confirmText="Delete"
          danger
          onConfirm={() => remove(toDelete)}
          onCancel={() => setToDelete(null)}
        />
      )}
    </div>
  );
}
