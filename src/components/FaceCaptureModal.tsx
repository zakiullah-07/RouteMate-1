import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Camera, CheckCircle2, RefreshCw, ShieldCheck, Upload, X } from 'lucide-react';

interface FaceCaptureModalProps {
  onClose: () => void;
  onCaptureComplete: (file: File, previewUrl: string) => void;
}

export function FaceCaptureModal({ onClose, onCaptureComplete }: FaceCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraError, setCameraError] = useState<string>('');
  const [cameraReady, setCameraReady] = useState(false);
  const [capturedPreview, setCapturedPreview] = useState<string | null>(null);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          if (active) {
            setCameraError(
              'Camera preview is not supported in this browser. Please upload a clear front-facing selfie photo below.'
            );
          }
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
          setCameraReady(true);
        }
      } catch {
        if (active) {
          setCameraError(
            'Camera access was blocked or unavailable. You can upload a clear front-facing selfie photo below.'
          );
        }
      }
    })();

    return () => {
      active = false;
      stopCamera();
    };
  }, []);

  const handleTakeSnapshot = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const w = video.videoWidth || 640;
    const h = video.videoHeight || 480;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `face-verification-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        setCapturedFile(file);
        setCapturedPreview(dataUrl);
        stopCamera();
      },
      'image/jpeg',
      0.9
    );
  };

  const handleFallbackUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCapturedFile(file);
        setCapturedPreview(reader.result);
        stopCamera();
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRetake = async () => {
    setCapturedPreview(null);
    setCapturedFile(null);
    setCameraError('');
    setCameraReady(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
        setCameraReady(true);
      }
    } catch {
      setCameraError('Could not restart camera. Please upload a selfie image below.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0B1220]/70 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="face-capture-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 28 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 28 }}
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 overflow-hidden shadow-2xl"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#059669] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 id="face-capture-title" className="font-display text-base font-bold text-[#0B1220]">
                Driver Live Face Verification
              </h2>
              <p className="text-xs text-slate-500">Matched privately against your CNIC &amp; License</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="relative aspect-[4/3] w-full rounded-2xl bg-[#0B1220] overflow-hidden flex items-center justify-center">
            {capturedPreview ? (
              <img
                src={capturedPreview}
                alt="Captured face verification selfie"
                className="w-full h-full object-cover"
              />
            ) : cameraError ? (
              <div className="p-6 text-center space-y-2">
                <Camera className="w-10 h-10 text-slate-400 mx-auto" />
                <p className="text-xs text-slate-300 leading-relaxed">{cameraError}</p>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />
                {/* Biometric Alignment Oval Guide */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                >
                  <div className="w-44 h-56 rounded-full border-2 border-dashed border-[#10B981]/90 shadow-[0_0_0_9999px_rgba(11,18,32,0.42)]" />
                </div>
              </>
            )}
            <canvas ref={canvasRef} className="hidden" />
          </div>

          <p className="text-xs text-slate-500 text-center">
            Center your face inside the frame in clear lighting without sunglasses or masks.
          </p>

          <div className="space-y-2.5">
            {capturedPreview && capturedFile ? (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleRetake}
                  className="min-h-[46px] rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#0B1220] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Retake</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCaptureComplete(capturedFile, capturedPreview);
                    onClose();
                  }}
                  className="min-h-[46px] rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Use This Photo</span>
                </button>
              </div>
            ) : (
              <>
                {cameraReady && !cameraError && (
                  <button
                    type="button"
                    onClick={handleTakeSnapshot}
                    className="w-full min-h-[48px] rounded-xl bg-[#0B1220] hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-4 h-4 text-[#10B981]" />
                    <span>Capture Live Selfie</span>
                  </button>
                )}

                <label className="w-full min-h-[46px] rounded-xl border border-slate-200 hover:border-[#059669] bg-slate-50 text-xs font-semibold text-[#0B1220] flex items-center justify-center gap-2 cursor-pointer">
                  <Upload className="w-4 h-4 text-[#059669]" />
                  <span>{cameraError ? 'Upload Clear Selfie Photo' : 'Or Upload Selfie Image'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="user"
                    onChange={handleFallbackUpload}
                    className="sr-only"
                  />
                </label>
              </>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
