"use client";

import { BrowserMultiFormatReader } from "@zxing/browser";
import { Camera, CircleHelp, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface CameraScannerProps {
  continuous: boolean;
  onContinuousChange: (continuous: boolean) => void;
  onDetected: (value: string) => void;
  onClose: () => void;
}

export function CameraScanner({ continuous, onContinuousChange, onDetected, onClose }: CameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [message, setMessage] = useState("Starting your camera…");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const lastDetected = useRef<{ value: string; at: number } | null>(null);
  const singleScanHandled = useRef(false);
  const continuousRef = useRef(continuous);
  const onDetectedRef = useRef(onDetected);

  useEffect(() => {
    continuousRef.current = continuous;
    onDetectedRef.current = onDetected;
  }, [continuous, onDetected]);

  useEffect(() => {
    let active = true;
    let stopScanner: (() => void) | null = null;
    const video = videoRef.current;

    const handleDetected = (value: string) => {
      const normalizedValue = value.trim();
      if (!active || !normalizedValue || singleScanHandled.current) return;

      const now = Date.now();
      const previous = lastDetected.current;
      const keepScanning = continuousRef.current;
      const shouldHandle = !keepScanning || previous?.value !== normalizedValue || now - previous.at > 1800;
      if (!shouldHandle) return;

      lastDetected.current = { value: normalizedValue, at: now };
      if (navigator.vibrate) navigator.vibrate(70);
      onDetectedRef.current(normalizedValue);

      if (keepScanning) {
        setMessage(`Scanned ${normalizedValue} · scan the next item`);
      } else {
        singleScanHandled.current = true;
        stopScanner?.();
      }
    };

    const start = async () => {
      try {
        if (!window.isSecureContext) {
          setCameraError("Camera access requires a secure connection (HTTPS). Open this POS over HTTPS, or use product search.");
          return;
        }
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError("Camera access is not available in this browser. You can still use a USB or Bluetooth scanner.");
          return;
        }
        if (!video) return;
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromVideoDevice(undefined, video, (result) => {
          if (result) handleDetected(result.getText());
        });
        stopScanner = controls.stop;
        if (!active || singleScanHandled.current) {
          controls.stop();
          return;
        }
        setMessage("Hold a barcode inside the frame");
      } catch (error) {
        if (!active) return;
        const errorName = error instanceof Error ? error.name : "";
        if (errorName === "NotAllowedError" || errorName === "PermissionDeniedError") {
          setCameraError("Camera access was denied. Allow camera access in your browser settings, then reopen the scanner.");
        } else if (errorName === "NotFoundError" || errorName === "DevicesNotFoundError") {
          setCameraError("No camera was found on this device. Use a USB or Bluetooth scanner, or search for the product.");
        } else if (errorName === "NotReadableError" || errorName === "TrackStartError") {
          setCameraError("The camera is already in use by another app. Close it and try again.");
        } else {
          setCameraError("Could not start camera scanning. Check camera permission and try again, or use product search.");
        }
      }
    };

    const startupTimer = window.setTimeout(() => void start(), 0);
    return () => {
      active = false;
      window.clearTimeout(startupTimer);
      stopScanner?.();
      if (video) video.srcObject = null;
    };
  }, []);

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal-card scanner-modal" role="dialog" aria-modal="true" aria-labelledby="scanner-title">
        <div className="modal-heading">
          <div>
            <span className="eyebrow">QUICK ADD</span>
            <h2 id="scanner-title">Scan a barcode</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close scanner"><X size={18} /></button>
        </div>
        <div className={`camera-stage ${cameraError ? "camera-stage-error" : ""}`}>
          {cameraError ? (
            <div className="camera-message">
              <CircleHelp size={32} />
              <p>{cameraError}</p>
            </div>
          ) : (
            <>
              <video ref={videoRef} className="camera-video" muted playsInline />
              <div className="scan-frame" aria-hidden="true"><span /><span /><span /><span /></div>
              <div className="camera-caption"><Camera size={15} /> {message}</div>
            </>
          )}
        </div>
        {!cameraError && <label className="scanner-continuous-toggle"><input type="checkbox" checked={continuous} onChange={(event) => onContinuousChange(event.target.checked)} /> Keep scanning after each barcode</label>}
        <p className="scanner-footnote">Your camera stays on this device. No video is uploaded.</p>
      </section>
    </div>
  );
}
