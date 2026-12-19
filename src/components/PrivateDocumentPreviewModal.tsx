import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Lock, X } from 'lucide-react';
import { fetchPrivateDocumentBlobUrl } from '../lib/api';

interface PrivateDocumentPreviewModalProps {
  docId: string;
  title: string;
  onClose: () => void;
}

export function PrivateDocumentPreviewModal({
  docId,
  title,
  onClose,
}: PrivateDocumentPreviewModalProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let generatedUrl: string | null = null;
    (async () => {
      try {
        const url = await fetchPrivateDocumentBlobUrl(docId);
        generatedUrl = url;
        if (active) setBlobUrl(url);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to preview document.');
        }
      }
    })();

    return () => {
      active = false;
      if (generatedUrl) URL.revokeObjectURL(generatedUrl);
    };
  }, [docId]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#06101F]/75 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <motion.div
        initial={{ opacity: 0, y: 28 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 28 }}
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 overflow-hidden shadow-2xl max-h-[88dvh] flex flex-col"
      >
        <div className="px-5 py-4 bg-[#06101F] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-4 h-4 text-[#10B981] shrink-0" />
            <h3 className="font-display text-sm sm:text-base font-bold truncate">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close document preview"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex items-center justify-center bg-slate-900/5 min-h-[260px]">
          {error ? (
            <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 px-4 py-3 rounded-xl">
              {error}
            </p>
          ) : !blobUrl ? (
            <p className="text-xs font-semibold text-slate-600">Loading private KYC document...</p>
          ) : (
            <img
              src={blobUrl}
              alt={title}
              className="max-h-[60dvh] w-auto rounded-2xl border border-slate-200 shadow-md object-contain"
            />
          )}
        </div>
      </motion.div>
    </div>
  );
}
