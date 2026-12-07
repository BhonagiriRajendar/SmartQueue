import React, { useEffect, useRef, useState, useCallback, useId } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  CameraIcon,
  StopIcon,
  PlayIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';
import Button from '../ui/Button';

/**
 * Extract qr_secret from either a full URL or direct secret string
 * @param {string} text
 * @returns {string}
 */
export function extractQrSecret(text) {
  if (!text) return '';
  const trimmed = text.trim();

  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = new URL(trimmed);
      const segments = url.pathname.split('/').filter(Boolean);
      return segments[segments.length - 1] || trimmed;
    }
  } catch {
    // Non-standard URL format fallback
  }

  if (trimmed.includes('/')) {
    const segments = trimmed.split('/').filter(Boolean);
    return segments[segments.length - 1] || trimmed;
  }

  return trimmed;
}

export function QRScanner({
  onScanSuccess,
  onScanError,
  autoStart = true,
  className = '',
}) {
  const generatedId = useId().replace(/:/g, '');
  const containerId = `qr-reader-${generatedId}`;

  const scannerRef = useRef(null);
  const isStoppingRef = useRef(false);

  const [isScanning, setIsScanning] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [lastScanned, setLastScanned] = useState(null);

  const stopScanner = useCallback(async () => {
    if (isStoppingRef.current) return;
    const scanner = scannerRef.current;
    if (!scanner) return;

    try {
      isStoppingRef.current = true;
      if (scanner.isScanning) {
        await scanner.stop();
      }
      scanner.clear();
      setIsScanning(false);
    } catch (err) {
      console.warn('Error while stopping QR scanner:', err);
    } finally {
      isStoppingRef.current = false;
    }
  }, []);

  const startScanner = useCallback(async () => {
    setCameraError(null);

    try {
      // Ensure element is mounted
      const element = document.getElementById(containerId);
      if (!element) return;

      if (!scannerRef.current) {
        scannerRef.current = new Html5Qrcode(containerId);
      }

      const scanner = scannerRef.current;

      // If already scanning, stop first
      if (scanner.isScanning) {
        await stopScanner();
      }

      const qrConfig = {
        fps: 10,
        qrbox: (viewfinderWidth, viewfinderHeight) => {
          const edge = Math.min(viewfinderWidth, viewfinderHeight) * 0.75;
          return { width: Math.max(200, Math.floor(edge)), height: Math.max(200, Math.floor(edge)) };
        },
        aspectRatio: 1.0,
      };

      await scanner.start(
        { facingMode: 'environment' },
        qrConfig,
        (decodedText, decodedResult) => {
          const secret = extractQrSecret(decodedText);
          setLastScanned(secret);

          if (onScanSuccess) {
            onScanSuccess(secret, decodedResult);
          }
        },
        (errorMessage) => {
          // Standard frame parsing failure — ignore normal decoding iterations
          if (onScanError) {
            onScanError(errorMessage);
          }
        }
      );

      setIsScanning(true);
    } catch (err) {
      console.error('Failed to initialize QR scanner:', err);
      let message = 'Unable to access camera. Please allow camera permissions.';
      if (err?.name === 'NotAllowedError' || err?.message?.includes('Permission')) {
        message = 'Camera permission denied. Please enable camera access in browser settings.';
      } else if (err?.name === 'NotFoundError' || err?.message?.includes('devices')) {
        message = 'No camera detected on this device.';
      }
      setCameraError(message);
      setIsScanning(false);
    }
  }, [containerId, onScanSuccess, onScanError, stopScanner]);

  useEffect(() => {
    let timeoutId;
    if (autoStart) {
      // Delay briefly to ensure DOM element is ready
      timeoutId = setTimeout(() => {
        startScanner();
      }, 150);
    }

    return () => {
      clearTimeout(timeoutId);
      if (scannerRef.current) {
        if (scannerRef.current.isScanning) {
          scannerRef.current
            .stop()
            .then(() => scannerRef.current.clear())
            .catch((error) => console.warn('Failed to stop QR scanner on unmount:', error));
        } else {
          try {
            scannerRef.current.clear();
          } catch (error) {
            console.warn('Failed to clear QR scanner on unmount:', error);
          }
        }
        scannerRef.current = null;
      }
    };
  }, [autoStart, startScanner]);

  const toggleScanning = () => {
    if (isScanning) {
      stopScanner();
    } else {
      startScanner();
    }
  };

  return (
    <div className={`flex flex-col items-center w-full max-w-md mx-auto ${className}`.trim()}>
      {/* Scanner Viewport Box */}
      <div className="relative w-full aspect-square bg-gray-900 rounded-3xl overflow-hidden shadow-card-lg border-2 border-gray-100 flex flex-col items-center justify-center">
        {/* html5-qrcode mounts inside this container */}
        <div id={containerId} className="w-full h-full overflow-hidden" />

        {/* Framing Overlay when scanning */}
        {isScanning && !cameraError && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-8">
            <div className="w-3/4 h-3/4 border-2 border-primary-500/80 rounded-2xl relative animate-pulse shadow-lg">
              {/* Corner brackets */}
              <div className="absolute -top-1 -left-1 w-5 h-5 border-t-4 border-l-4 border-primary-400 rounded-tl-lg" />
              <div className="absolute -top-1 -right-1 w-5 h-5 border-t-4 border-r-4 border-primary-400 rounded-tr-lg" />
              <div className="absolute -bottom-1 -left-1 w-5 h-5 border-b-4 border-l-4 border-primary-400 rounded-bl-lg" />
              <div className="absolute -bottom-1 -right-1 w-5 h-5 border-b-4 border-r-4 border-primary-400 rounded-br-lg" />
            </div>
          </div>
        )}

        {/* Error overlay */}
        {cameraError && (
          <div className="absolute inset-0 bg-gray-900/90 backdrop-blur-sm p-6 flex flex-col items-center justify-center text-center text-white z-10">
            <ExclamationTriangleIcon className="w-12 h-12 text-amber-400 mb-3" />
            <h4 className="text-base font-semibold mb-1">Camera Access Issue</h4>
            <p className="text-xs text-gray-300 leading-relaxed max-w-xs mb-4">
              {cameraError}
            </p>
            <Button size="sm" variant="primary" onClick={startScanner}>
              Try Again
            </Button>
          </div>
        )}

        {/* Stopped State */}
        {!isScanning && !cameraError && (
          <div className="absolute inset-0 bg-gray-900/80 backdrop-blur-sm flex flex-col items-center justify-center text-center text-white z-10 p-6">
            <CameraIcon className="w-14 h-14 text-gray-500 mb-3" />
            <p className="text-sm font-medium text-gray-300 mb-4">Camera is paused</p>
            <Button
              size="sm"
              variant="primary"
              leftIcon={<PlayIcon className="w-4 h-4" />}
              onClick={startScanner}
            >
              Start Camera
            </Button>
          </div>
        )}
      </div>

      {/* Instructions & Controls */}
      <div className="mt-4 text-center space-y-3 w-full">
        <p className="text-xs text-gray-500 max-w-xs mx-auto">
          Position the QR code inside the viewfinder box to automatically scan the patient token.
        </p>

        {lastScanned && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-medium border border-emerald-200">
            <span>Scanned:</span>
            <span className="font-mono font-bold truncate max-w-[140px]">{lastScanned}</span>
          </div>
        )}

        <div className="flex justify-center pt-1">
          <Button
            size="md"
            variant={isScanning ? 'outline' : 'primary'}
            className={isScanning ? '!border-red-400 !text-red-600 hover:!bg-red-50' : ''}
            leftIcon={isScanning ? <StopIcon className="w-4 h-4" /> : <PlayIcon className="w-4 h-4" />}
            onClick={toggleScanning}
          >
            {isScanning ? 'Stop Camera' : 'Start Camera'}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default QRScanner;
