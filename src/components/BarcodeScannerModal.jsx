import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  RefreshCw,
  ScanLine,
  SwitchCamera,
  X,
} from 'lucide-react';
import { createBarcodeDeduplicator } from '../utils/barcode.js';

const SUPPORTED_FORMATS = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.QR_CODE,
];

export default function BarcodeScannerModal({
  isOpen,
  onClose,
  onDetected,
  title = 'Scan Product Barcode',
  subtitle = 'Point webcam/mobile camera at an EAN-13 or Code 128 barcode, or use a USB/Bluetooth scanner.',
  autoCloseOnSuccess = false,
  lastScanFeedback = null,
}) {
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const deduplicatorRef = useRef(createBarcodeDeduplicator(1800));
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;

  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [cameraStatus, setCameraStatus] = useState('initializing'); // 'initializing' | 'active' | 'error'
  const [cameraError, setCameraError] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [continuousMode, setContinuousMode] = useState(!autoCloseOnSuccess);

  const stopCamera = useCallback(() => {
    try {
      controlsRef.current?.stop();
    } catch {
      // ignore stop errors
    }
    controlsRef.current = null;
    const videoEl = videoRef.current;
    if (videoEl && videoEl.srcObject) {
      const stream = videoEl.srcObject;
      stream.getTracks().forEach((track) => track.stop());
      videoEl.srcObject = null;
    }
  }, []);

  const startScanner = useCallback(
    async (preferredDeviceId = '') => {
      stopCamera();
      setCameraStatus('initializing');
      setCameraError('');
      deduplicatorRef.current.reset();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraStatus('error');
        setCameraError(
          'Camera API is unavailable in this browser context (requires HTTPS or localhost). You can still scan using USB/Bluetooth scanner or manual input below.'
        );
        return;
      }

      try {
        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, SUPPORTED_FORMATS);
        hints.set(DecodeHintType.TRY_HARDER, true);

        const reader = new BrowserMultiFormatReader(hints);
        const videoDevices = await BrowserMultiFormatReader.listVideoInputDevices();
        setDevices(videoDevices);

        let chosenId = preferredDeviceId;
        if (!chosenId && videoDevices.length > 0) {
          const backCam = videoDevices.find((d) =>
            /back|rear|environment/i.test(d.label || '')
          );
          chosenId = backCam ? backCam.deviceId : videoDevices[0].deviceId;
          setSelectedDeviceId(chosenId);
        }

        const handleDecoded = async (result) => {
          if (!result) return;
          const text = result.getText?.()?.trim();
          if (!text) return;
          if (!deduplicatorRef.current.shouldAccept(text)) return;

          const accepted = await onDetectedRef.current?.(text, 'camera');
          if (accepted && !continuousMode) {
            stopCamera();
            onClose();
          }
        };

        if (chosenId) {
          controlsRef.current = await reader.decodeFromVideoDevice(
            chosenId,
            videoRef.current,
            handleDecoded
          );
        } else {
          controlsRef.current = await reader.decodeFromConstraints(
            { video: { facingMode: { ideal: 'environment' } } },
            videoRef.current,
            handleDecoded
          );
        }
        setCameraStatus('active');
      } catch (err) {
        stopCamera();
        setCameraStatus('error');
        const msg = err?.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access in browser settings or use USB/manual barcode input below.'
          : err?.name === 'NotFoundError'
          ? 'No camera device detected. Connect a webcam or use a USB/Bluetooth barcode scanner below.'
          : err?.message || 'Unable to start camera scanner.';
        setCameraError(msg);
      }
    },
    [continuousMode, onClose, stopCamera]
  );

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return undefined;
    }
    startScanner(selectedDeviceId);
    return () => {
      stopCamera();
    };
  }, [isOpen, selectedDeviceId]);

  if (!isOpen) return null;

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    const clean = manualCode.trim();
    if (!clean) return;
    const ok = await onDetectedRef.current?.(clean, 'manual');
    setManualCode('');
    if (ok && !continuousMode) {
      stopCamera();
      onClose();
    }
  };

  const handleClose = () => {
    stopCamera();
    onClose();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <h3 className="modal-title flex items-center gap-2">
              <Camera size={18} className="text-green" />
              {title}
            </h3>
            <div className="text-secondary" style={{ fontSize: 12, marginTop: 2 }}>
              {subtitle}
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={handleClose} aria-label="Close scanner">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body grid" style={{ gap: 14 }}>
          {/* Camera Controls Bar */}
          <div className="flex items-center justify-between wrap gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`badge ${
                  cameraStatus === 'active'
                    ? 'badge-green'
                    : cameraStatus === 'error'
                    ? 'badge-danger'
                    : 'badge-warning'
                }`}
              >
                {cameraStatus === 'active'
                  ? 'Camera Live'
                  : cameraStatus === 'error'
                  ? 'Camera Unavailable'
                  : 'Starting Camera...'}
              </span>

              {devices.length > 1 && (
                <div className="flex items-center gap-2">
                  <SwitchCamera size={15} className="text-secondary" />
                  <select
                    className="select"
                    style={{ width: 200, padding: '5px 8px', fontSize: 12.5 }}
                    value={selectedDeviceId}
                    onChange={(e) => setSelectedDeviceId(e.target.value)}
                  >
                    {devices.map((d, idx) => (
                      <option key={d.deviceId || idx} value={d.deviceId}>
                        {d.label || `Camera ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <label
              className="flex items-center gap-2 text-secondary"
              style={{ fontSize: 12.5, cursor: 'pointer' }}
            >
              <input
                type="checkbox"
                checked={continuousMode}
                onChange={(e) => setContinuousMode(e.target.checked)}
              />
              Keep open for continuous scans
            </label>
          </div>

          {/* Live Video Preview + Scanning Reticle */}
          <div
            style={{
              position: 'relative',
              background: '#080808',
              borderRadius: 12,
              overflow: 'hidden',
              border: '1px solid var(--border-color)',
              minHeight: 260,
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <video
              ref={videoRef}
              muted
              playsInline
              style={{
                width: '100%',
                maxHeight: 310,
                objectFit: 'cover',
                display: cameraStatus === 'error' ? 'none' : 'block',
              }}
            />

            {cameraStatus === 'active' && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  pointerEvents: 'none',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <div
                  style={{
                    width: '74%',
                    maxWidth: 340,
                    height: 130,
                    border: '2px solid rgba(0, 230, 118, 0.85)',
                    borderRadius: 12,
                    boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.42)',
                    position: 'relative',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      height: 2,
                      background: '#00E676',
                      boxShadow: '0 0 12px #00E676',
                      animation: 'scanSweep 2s ease-in-out infinite',
                    }}
                  />
                </div>
                <style>{`
                  @keyframes scanSweep {
                    0%, 100% { top: 14%; }
                    50% { top: 82%; }
                  }
                `}</style>
              </div>
            )}

            {cameraStatus === 'error' && (
              <div style={{ padding: 24, textAlign: 'center', maxWidth: 440 }}>
                <AlertCircle size={32} className="text-danger" style={{ marginBottom: 8 }} />
                <div style={{ fontWeight: 700, marginBottom: 6 }}>Camera Not Active</div>
                <div className="text-secondary" style={{ fontSize: 13, marginBottom: 14 }}>
                  {cameraError}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => startScanner(selectedDeviceId)}
                >
                  <RefreshCw size={14} /> Retry Camera
                </button>
              </div>
            )}
          </div>

          {/* Scan Confirmation Banner */}
          {lastScanFeedback && (
            <div
              style={{
                background:
                  lastScanFeedback.ok ? 'var(--green-soft)' : 'var(--danger-soft)',
                border: `1px solid ${
                  lastScanFeedback.ok ? 'var(--green-border)' : 'rgba(255,82,82,0.4)'
                }`,
                borderRadius: 10,
                padding: '10px 12px',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                fontSize: 13,
              }}
            >
              {lastScanFeedback.ok ? (
                <CheckCircle2 size={18} className="text-green" style={{ flexShrink: 0 }} />
              ) : (
                <AlertCircle size={18} className="text-danger" style={{ flexShrink: 0 }} />
              )}
              <div style={{ flex: 1 }}>
                <strong>{lastScanFeedback.message}</strong>
                {lastScanFeedback.code && (
                  <div className="mono text-secondary" style={{ fontSize: 11.5 }}>
                    Barcode: {lastScanFeedback.code}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* USB / Manual Fallback Input */}
          <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
            <div className="input-icon-wrap" style={{ flex: 1 }}>
              <ScanLine size={16} className="text-green" />
              <input
                className="input mono"
                placeholder="Or scan via USB/Bluetooth / type barcode & press Enter..."
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary">
              Lookup
            </button>
          </form>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={handleClose}>
            Done & Close Camera
          </button>
        </div>
      </div>
    </div>
  );
}
