'use client';

import 'react-image-crop/dist/ReactCrop.css';
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import ReactCrop, { centerCrop, makeAspectCrop, type Crop, type PixelCrop } from 'react-image-crop';
import {
  ACCEPTED_IMAGE_TYPES,
  ASPECT_PRESETS,
  IMAGE_PROFILES,
  prepareCroppedImage,
  type AspectPresetId,
  type ImageProfileId,
} from './image-preparation';

type AdminCall = <T>(path: string, body?: object, method?: string) => Promise<T>;

type PresignMediaResponse = {
  bucket: string;
  objectKey: string;
  uploadUrl: string;
  publicUrl: string;
  contentType: string;
  expiresInSeconds: number;
};

type PreparedMeta = {
  width: number;
  height: number;
  bytes: number;
};

export function ImagePickerWithCrop({
  call,
  folder,
  value,
  onChange,
  defaultAspect = 'landscape',
  label = 'Cover photo',
  inputName = 'imageUrl',
}: {
  call: AdminCall;
  folder: 'courses' | 'sponsorships' | 'opportunities';
  value: string;
  onChange: (nextUrl: string) => void;
  defaultAspect?: AspectPresetId;
  label?: string;
  inputName?: string;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const objectUrlRef = useRef<string | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [aspectPreset, setAspectPreset] = useState<AspectPresetId>(defaultAspect);
  const [customW, setCustomW] = useState(16);
  const [customH, setCustomH] = useState(9);
  const [profileId, setProfileId] = useState<ImageProfileId>('standard');
  const [rotateDeg, setRotateDeg] = useState(0);
  const [originalSourceUrl, setOriginalSourceUrl] = useState<string | null>(null);
  const [crop, setCrop] = useState<Crop>();
  const [completedCrop, setCompletedCrop] = useState<PixelCrop>();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [preparedMeta, setPreparedMeta] = useState<PreparedMeta | null>(null);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      if (originalSourceUrl && originalSourceUrl !== objectUrlRef.current) URL.revokeObjectURL(originalSourceUrl);
    };
  }, [originalSourceUrl]);

  function resolvedAspectRatio(naturalWidth?: number, naturalHeight?: number): number | undefined {
    if (aspectPreset === 'custom') {
      return customW > 0 && customH > 0 ? customW / customH : undefined;
    }
    if (aspectPreset === 'original') {
      if (naturalWidth && naturalHeight) return naturalWidth / naturalHeight;
      return undefined;
    }
    return ASPECT_PRESETS.find((preset) => preset.id === aspectPreset)?.ratio;
  }

  function resetCropForDimensions(naturalWidth: number, naturalHeight: number, nextAspect = aspectPreset) {
    const ratio =
      nextAspect === 'custom'
        ? customW > 0 && customH > 0
          ? customW / customH
          : undefined
        : nextAspect === 'original'
          ? naturalWidth / naturalHeight
          : ASPECT_PRESETS.find((preset) => preset.id === nextAspect)?.ratio;

    const nextCrop = ratio
      ? centerCrop(
          makeAspectCrop({ unit: '%', width: 90 }, ratio, naturalWidth, naturalHeight),
          naturalWidth,
          naturalHeight,
        )
      : ({ unit: '%', x: 5, y: 5, width: 90, height: 90 } as Crop);
    setCrop(nextCrop);
  }

  function openSourceFile(file: File) {
    setError('');
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      setError('Unsupported image format. Choose JPEG, PNG, or WebP.');
      return;
    }
    if (file.size > 100_000_000) {
      setError('Source file exceeds 100 MB limit.');
      return;
    }
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const nextObjectUrl = URL.createObjectURL(file);
    objectUrlRef.current = nextObjectUrl;
    setOriginalSourceUrl(nextObjectUrl);
    setSourceUrl(nextObjectUrl);
    setRotateDeg(0);
    setAspectPreset(defaultAspect);
    setDialogOpen(true);
  }

  function applyRotation(deg: number) {
    const img = imageRef.current;
    if (!img) return;
    const canvas = document.createElement('canvas');
    const swap = deg % 180 !== 0;
    canvas.width = swap ? img.naturalHeight : img.naturalWidth;
    canvas.height = swap ? img.naturalWidth : img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((deg * Math.PI) / 180);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const nextUrl = URL.createObjectURL(blob);
      if (sourceUrl && sourceUrl !== originalSourceUrl) URL.revokeObjectURL(sourceUrl);
      setSourceUrl(nextUrl);
      setRotateDeg(0);
    }, 'image/png');
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) openSourceFile(file);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) openSourceFile(file);
  }

  async function handleConfirmCrop() {
    const img = imageRef.current;
    if (!img || !completedCrop || completedCrop.width <= 0 || completedCrop.height <= 0) {
      setError('Select a crop region before confirming.');
      return;
    }

    setUploading(true);
    setError('');
    try {
      const scaleX = img.naturalWidth / img.width;
      const scaleY = img.naturalHeight / img.height;
      const prepared = await prepareCroppedImage({
        image: img,
        cropPixels: {
          x: completedCrop.x * scaleX,
          y: completedCrop.y * scaleY,
          width: completedCrop.width * scaleX,
          height: completedCrop.height * scaleY,
        },
        rotateDeg,
        profileId,
      });

      const presigned = await call<PresignMediaResponse>('/storage/presign-media', {
        folder,
        contentType: prepared.mimeType,
        sizeBytes: prepared.bytes,
      });

      const putRes = await fetch(presigned.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': prepared.mimeType },
        body: prepared.blob,
      });
      if (!putRes.ok) {
        throw new Error(`Upload failed (${putRes.status}). Please retry.`);
      }

      onChange(presigned.publicUrl);
      setPreparedMeta({ width: prepared.width, height: prepared.height, bytes: prepared.bytes });
      setDialogOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to optimize and upload image.');
    } finally {
      setUploading(false);
    }
  }

  const activeRatio = resolvedAspectRatio(imageRef.current?.naturalWidth, imageRef.current?.naturalHeight);

  return (
    <div className="pa-stack" style={{ gap: '0.5rem' }}>
      {inputName && <input type="hidden" name={inputName} value={value} />}
      <span className="pa-meta" style={{ fontWeight: 600, color: 'var(--navy)' }}>{label}</span>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      {value ? (
        <div className="pa-media-preview-tile">
          <img src={value} alt={label} className="pa-media-preview-img" />
          <div style={{ flex: 1, minWidth: 0 }}>
            {preparedMeta ? (
              <p className="pa-meta" style={{ marginBottom: '0.35rem' }}>
                Optimized · {preparedMeta.width} × {preparedMeta.height} px · {Math.round(preparedMeta.bytes / 1000)} KB
              </p>
            ) : (
              <p className="pa-meta" style={{ marginBottom: '0.35rem' }}>Cover photo attached</p>
            )}
            <div className="actions">
              {sourceUrl && (
                <button
                  type="button"
                  className="pa-btn-secondary pa-btn-sm"
                  onClick={() => setDialogOpen(true)}
                >
                  Edit crop
                </button>
              )}
              <button
                type="button"
                className="pa-btn-secondary pa-btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                Replace image
              </button>
              <button
                type="button"
                className="pa-btn-secondary pa-btn-sm"
                onClick={() => {
                  onChange('');
                  setPreparedMeta(null);
                }}
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          className={dragActive ? 'pa-dropzone active' : 'pa-dropzone'}
          onDragOver={(event) => {
            event.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
        >
          <p style={{ margin: 0, fontWeight: 600 }}>Drop an image here, or browse to crop &amp; optimize</p>
          <p className="pa-meta" style={{ margin: '0.2rem 0 0.6rem' }}>JPEG, PNG, or WebP · Auto-cropped &amp; optimized (&le; 300 KB)</p>
          <button
            type="button"
            className="pa-btn-secondary pa-btn-sm"
            onClick={() => fileInputRef.current?.click()}
          >
            Browse image
          </button>
        </div>
      )}

      <details>
        <summary className="pa-meta" style={{ cursor: 'pointer' }}>Or paste an image URL</summary>
        <input
          type="url"
          value={value}
          maxLength={500}
          placeholder="https://..."
          onChange={(event) => {
            onChange(event.target.value);
            setPreparedMeta(null);
          }}
          style={{ marginTop: '0.35rem' }}
        />
      </details>

      {error && !dialogOpen && <p role="alert">{error}</p>}

      {dialogOpen && sourceUrl && (
        <div className="pa-modal-backdrop" role="dialog" aria-modal="true" aria-label="Crop and optimize image">
          <div className="pa-modal">
            <div className="pa-card-head">
              <h2>Crop &amp; optimize image</h2>
              <button
                type="button"
                className="pa-btn-secondary pa-btn-sm"
                disabled={uploading}
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </button>
            </div>

            <div className="pa-crop-toolbar">
              <div className="actions">
                {ASPECT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={aspectPreset === preset.id ? 'pa-btn pa-btn-sm' : 'pa-btn-secondary pa-btn-sm'}
                    onClick={() => {
                      setAspectPreset(preset.id as AspectPresetId);
                      if (imageRef.current) {
                        resetCropForDimensions(
                          imageRef.current.naturalWidth,
                          imageRef.current.naturalHeight,
                          preset.id as AspectPresetId,
                        );
                      }
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {aspectPreset === 'custom' && (
                <div className="pa-filter-row" style={{ marginTop: '0.5rem' }}>
                  <label>
                    Width ratio
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={customW}
                      onChange={(event) => setCustomW(Math.max(1, Number(event.target.value) || 1))}
                    />
                  </label>
                  <label>
                    Height ratio
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={customH}
                      onChange={(event) => setCustomH(Math.max(1, Number(event.target.value) || 1))}
                    />
                  </label>
                </div>
              )}

              <div className="pa-filter-row" style={{ marginTop: '0.5rem' }}>
                <label>
                  Optimization budget
                  <select value={profileId} onChange={(event) => setProfileId(event.target.value as ImageProfileId)}>
                    {Object.values(IMAGE_PROFILES).map((prof) => (
                      <option key={prof.id} value={prof.id}>{prof.label}</option>
                    ))}
                  </select>
                </label>
                <div className="actions" style={{ alignItems: 'flex-end' }}>
                  <button
                    type="button"
                    className="pa-btn-secondary pa-btn-sm"
                    onClick={() => applyRotation(90)}
                  >
                    Rotate 90&deg;
                  </button>
                  <button
                    type="button"
                    className="pa-btn-secondary pa-btn-sm"
                    onClick={() => {
                      setRotateDeg(0);
                      if (originalSourceUrl && sourceUrl !== originalSourceUrl) {
                        if (sourceUrl) URL.revokeObjectURL(sourceUrl);
                        setSourceUrl(originalSourceUrl);
                      } else if (imageRef.current) {
                        resetCropForDimensions(imageRef.current.naturalWidth, imageRef.current.naturalHeight);
                      }
                    }}
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>

            <div className="pa-crop-stage">
              <ReactCrop
                crop={crop}
                onChange={(_, percentCrop) => setCrop(percentCrop)}
                onComplete={(pixelCrop) => setCompletedCrop(pixelCrop)}
                aspect={activeRatio}
                keepSelection
              >
                <img
                  ref={imageRef}
                  src={sourceUrl}
                  alt="Crop preview"
                  style={{ maxHeight: '55vh', maxWidth: '100%' }}
                  onLoad={(event) => {
                    const target = event.currentTarget;
                    resetCropForDimensions(target.naturalWidth, target.naturalHeight);
                  }}
                />
              </ReactCrop>
            </div>

            {error && <p role="alert">{error}</p>}

            <div className="pa-card-head" style={{ paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
              <span className="pa-meta">Cropped at 97% WebP quality with gentle auto-sizing.</span>
              <div className="actions">
                <button
                  type="button"
                  className="pa-btn-secondary"
                  disabled={uploading}
                  onClick={() => setDialogOpen(false)}
                >
                  Cancel
                </button>
                <button type="button" disabled={uploading} onClick={() => void handleConfirmCrop()}>
                  {uploading ? 'Optimizing & uploading…' : 'Use image'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
