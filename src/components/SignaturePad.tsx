import { useEffect, useRef, useState } from 'react';
import { Eraser } from 'lucide-react';
import type { SignatureType } from '../types/models';

interface SignaturePadProps {
  signatureType: SignatureType;
  onSignatureTypeChange: (type: SignatureType) => void;
  signedName: string;
  onSignedNameChange: (name: string) => void;
  onSignatureDataChange: (dataUrl: string) => void;
  disabled?: boolean;
}

export function SignaturePad({
  signatureType,
  onSignatureTypeChange,
  signedName,
  onSignedNameChange,
  onSignatureDataChange,
  disabled = false,
}: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasStroke, setHasStroke] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || signatureType !== 'drawn') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = '#363333';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, [signatureType]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    if (!hasStroke) setHasStroke(true);
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas && hasStroke) {
      onSignatureDataChange(canvas.toDataURL('image/png'));
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
    onSignatureDataChange('');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="inline-flex items-center p-1 bg-[#f2ecec] rounded-md border border-[#e7e0df]">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSignatureTypeChange('drawn')}
            className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
              signatureType === 'drawn'
                ? 'bg-white text-[#363333] shadow-xs'
                : 'text-[#6e6767] hover:text-[#363333]'
            }`}
          >
            Draw Signature
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              onSignatureTypeChange('typed');
              onSignatureDataChange('');
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
              signatureType === 'typed'
                ? 'bg-white text-[#363333] shadow-xs'
                : 'text-[#6e6767] hover:text-[#363333]'
            }`}
          >
            Type Signature
          </button>
        </div>

        {signatureType === 'drawn' && (
          <button
            type="button"
            disabled={disabled}
            onClick={handleClear}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#6e6767] hover:text-[#363333] transition-colors whitespace-nowrap shrink-0"
          >
            <Eraser className="w-3.5 h-3.5" />
            Clear pad
          </button>
        )}
      </div>

      {signatureType === 'drawn' ? (
        <div className="relative bg-white border border-dashed border-[#c9bebe] rounded-md overflow-hidden">
          <canvas
            ref={canvasRef}
            width={620}
            height={160}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="w-full h-36 sm:h-40 touch-none cursor-crosshair block"
          />
          {!hasStroke && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-[#9c9292]">
              Sign here using mouse or touch
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-[#d8cfce] rounded-md px-5 py-6 text-center">
          <p
            className="text-3xl sm:text-4xl italic text-[#363333] min-h-11 tracking-wide"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {signedName.trim() || 'Your signature preview'}
          </p>
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-[#363333] mb-1.5" htmlFor="signed-name-input">
          Full Name for Sign-Off <span className="text-[#9b4b54]">*</span>
        </label>
        <input
          id="signed-name-input"
          type="text"
          disabled={disabled}
          value={signedName}
          maxLength={120}
          onChange={(e) => onSignedNameChange(e.target.value)}
          placeholder="Type your full legal name"
          className="w-full h-11 px-3.5 bg-white border border-[#d8cfce] rounded-md text-sm text-[#363333] placeholder:text-[#9c9292] focus:outline-none focus:border-[#9b4b54] focus:ring-2 focus:ring-[#efa4a9]/40"
        />
      </div>
    </div>
  );
}
