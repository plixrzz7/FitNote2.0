import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  Camera,
  CheckCircle2,
  ChevronDown,
  FlipHorizontal2,
  Plus,
  RefreshCw,
  Ruler,
  Search,
  ShieldCheck,
  Shirt,
  Sparkles,
  SwitchCamera,
  Timer,
  Upload,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import {
  buildFrameStyleAdvice,
  type FrameSomatotype,
  type FrameStyleAdvice,
} from '../lib/aptumAnthropometrics';
import {
  createRequestDebouncer,
  runViewTransition,
  triggerHaptic,
} from '../lib/microInteractions';
import { compareBodyProfileToChart } from '../lib/sizingEngine';
import { getCategoryStyleGuidance } from '../lib/styleRecommendations';
import { RadialScanPulse } from './RadialScanPulse';
import { StyleElevationCard } from './StyleElevationCard';
import type {
  Brand,
  FitPreference,
  FitProfile,
  Measurement,
  ShopperDepartment,
  SizeChart,
} from '../types/fitnote';

interface ScanPhotoItem {
  id: string;
  angle: 'front' | 'side' | 'full';
  dataUrl: string;
  base64: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
}

interface AiFitScanResult {
  photo_usable: boolean;
  detected_department: ShopperDepartment;
  photos_analyzed: number;
  quality_feedback: string;
  estimated_height_cm: number;
  chest_cm: number;
  waist_cm: number;
  hips_cm: number;
  inseam_cm: number;
  shoulder_width_cm: number;
  recommended_flat_width_cm: number;
  confidence_level: 'high' | 'medium' | 'low';
  uncertainty_cm: number;
  can_improve_with_more_photos: boolean;
  recommended_next_angle: string;
  calibration_notes: string;
  detected_build?: string;
  clothing_bulk_class?: string;
  adaptations_applied?: string[];
  frame_summary: string;
  fit_tips: string[];
  style_advice?: FrameStyleAdvice;
}

interface AiFitScanModalProps {
  open: boolean;
  activeProfile: FitProfile | null;
  savedProfiles: FitProfile[];
  brands: Brand[];
  charts: SizeChart[];
  measurements: Measurement[];
  onClose: () => void;
  onSaveProfile: (profile: FitProfile, mode: 'save_new' | 'update_active' | 'session_only') => void;
  onShopCatalogPiece?: (query: string) => void;
}

type CaptureTab = 'upload' | 'camera';
type CameraFacing = 'environment' | 'user';
type TimerOption = 0 | 3 | 5 | 10;
type ScanDepartmentChoice = 'Auto' | ShopperDepartment;
type WizardStep = 1 | 2 | 3;
type PassportCut = 'regular' | 'slim' | 'oversized';

const STEP_LABELS: Record<WizardStep, string> = {
  1: 'Photo',
  2: 'Height & Weight',
  3: 'Fit Preference',
};

const FIT_PREFERENCE_OPTIONS: ReadonlyArray<{
  id: FitPreference;
  label: string;
  description: string;
}> = [
  {
    id: 'fitted',
    label: 'Fitted',
    description: 'Hugs your body closely with minimal extra fabric.',
  },
  {
    id: 'regular',
    label: 'Regular',
    description: 'Balanced everyday drape—not tight, not baggy.',
  },
  {
    id: 'relaxed',
    label: 'Relaxed',
    description: 'Extra room across chest, waist, and legs for easy movement.',
  },
  {
    id: 'oversized',
    label: 'Oversized',
    description: 'Dropped shoulders and a boxy, intentionally roomy silhouette.',
  },
];

const POPULAR_BRAND_ORDER: readonly string[] = [
  'Uniqlo',
  'Zara',
  'H&M',
  'Cotton On',
  'Nike',
  'Adidas',
  'Love, Bonito',
  'COS',
  "Levi's",
  'Puma',
  'lululemon',
  'MUJI',
  'Mango',
  'Pull&Bear',
];

function splitSizeLabel(raw: string): { primary: string; secondary: string | null } {
  const match = raw.trim().match(/^([^(]+?)\s*\(([^)]+)\)$/);
  if (!match) {
    return { primary: raw.trim(), secondary: null };
  }
  return { primary: match[1].trim(), secondary: match[2].trim() };
}

function inferSomatotypeFromBuild(detectedBuild?: string): FrameSomatotype {
  const lower = (detectedBuild ?? '').toLowerCase();
  if (lower.includes('lean') || lower.includes('slim') || lower.includes('narrow')) {
    return 'lean_slim';
  }
  if (lower.includes('athletic') || lower.includes('taper')) {
    return 'athletic_taper';
  }
  if (lower.includes('curvy') || lower.includes('full')) {
    return 'curvy_full';
  }
  if (lower.includes('broad') || lower.includes('muscular') || lower.includes('wide')) {
    return 'broad_muscular';
  }
  return 'balanced_average';
}

function cmToFeetInches(cmValue: number): string {
  if (!Number.isFinite(cmValue) || cmValue <= 0) return '';
  const totalInches = Math.round(cmValue / 2.54);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  return `${feet}'${inches}"`;
}

async function compressImageToJpegBase64(
  source: File | Blob,
  maxDimension = 768
): Promise<{
  dataUrl: string;
  base64: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(source);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Could not initialize image processor.');
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        const base64 = dataUrl.split(',')[1] ?? '';
        URL.revokeObjectURL(objectUrl);
        resolve({ dataUrl, base64, mimeType: 'image/jpeg', width, height });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read that image file. Please try a JPEG, PNG, or WebP photo.'));
    };
    img.src = objectUrl;
  });
}

export const AiFitScanModal: React.FC<AiFitScanModalProps> = ({
  open,
  activeProfile,
  savedProfiles,
  brands,
  charts,
  measurements,
  onClose,
  onSaveProfile,
  onShopCatalogPiece,
}) => {
  const [step, setStep] = useState<WizardStep>(1);
  const [captureTab, setCaptureTab] = useState<CaptureTab>('upload');
  const [unitSystem, setUnitSystem] = useState<'metric' | 'imperial'>('metric');
  const [heightCm, setHeightCm] = useState<string>('');
  const [heightFt, setHeightFt] = useState<string>('');
  const [heightIn, setHeightIn] = useState<string>('');
  const [aiEstimatedHeightCm, setAiEstimatedHeightCm] = useState<number | null>(null);
  const [heightEstimateNote, setHeightEstimateNote] = useState<string>('');
  const [heightEstimateConfidence, setHeightEstimateConfidence] = useState<'high' | 'medium' | 'low' | null>(null);
  const [isEstimatingHeight, setIsEstimatingHeight] = useState<boolean>(false);
  const [heightEditedManually, setHeightEditedManually] = useState<boolean>(false);
  const heightEditedManuallyRef = useRef<boolean>(false);
  const heightEstimateCacheRef = useRef<
    Map<
      string,
      {
        estimated_height_cm: number | null;
        detected_department: ShopperDepartment;
        confidence: 'high' | 'medium' | 'low';
        note: string;
      }
    >
  >(new Map());
  const lastEstimatedPhotoSigRef = useRef<string>('');
  const [weightKg, setWeightKg] = useState<string>('');
  const [weightLbs, setWeightLbs] = useState<string>('');
  const [departmentChoice, setDepartmentChoice] = useState<ScanDepartmentChoice>(
    activeProfile?.department ?? 'Auto'
  );
  const [resolvedDepartment, setResolvedDepartment] = useState<ShopperDepartment>('Unisex');
  const [passportCategory, setPassportCategory] = useState<'Tops' | 'Trousers'>('Tops');
  const [passportCut, setPassportCut] = useState<PassportCut>('regular');
  const [brandSearch, setBrandSearch] = useState<string>('');
  const [showAllBrands, setShowAllBrands] = useState<boolean>(false);
  const [openResultPanel, setOpenResultPanel] = useState<'styles' | 'elevate' | 'brands' | null>(null);
  const [showMeasurementsEditor, setShowMeasurementsEditor] = useState<boolean>(false);
  const [preference, setPreference] = useState<FitPreference>(
    activeProfile?.preference ?? 'regular'
  );

  // Photos & Upgraded Camera state (default rear camera, flip switch, unmirrored default, self-timer)
  const [photos, setPhotos] = useState<ScanPhotoItem[]>([]);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<CameraFacing>('environment');
  const [mirrorPreview, setMirrorPreview] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState<TimerOption>(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [cameraError, setCameraError] = useState<string>('');
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerIntervalRef = useRef<number | null>(null);
  const extraPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [apiError, setApiError] = useState<string>('');
  const [stepError, setStepError] = useState<string>('');
  const [scanResult, setScanResult] = useState<AiFitScanResult | null>(null);

  // Editable measurement overrides after AI scan
  const [editChest, setEditChest] = useState<string>('');
  const [editWaist, setEditWaist] = useState<string>('');
  const [editHips, setEditHips] = useState<string>('');
  const [editInseam, setEditInseam] = useState<string>('');

  // Save prompt
  const [saveChoice, setSaveChoice] = useState<'ask' | 'save_new' | 'update_active'>('ask');
  const [profileName, setProfileName] = useState<string>('');

  const [analysisStageIdx, setAnalysisStageIdx] = useState(0);
  const analysisStages = [
    'Initializing vision tensors & proportions...',
    'Calibrating ISO 8559 tape widths & depth ratios...',
    'Cross-referencing verified brand size charts...',
    'Finalizing multi-brand size passport...',
  ];

  useEffect(() => {
    if (!isAnalyzing) {
      setAnalysisStageIdx(0);
      return;
    }
    const interval = window.setInterval(() => {
      setAnalysisStageIdx((prev) => (prev + 1) % analysisStages.length);
    }, 650);
    return () => clearInterval(interval);
  }, [isAnalyzing]);

  const clearCountdown = useCallback(() => {
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    setCountdown(null);
  }, []);

  const stopCamera = useCallback(() => {
    clearCountdown();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, [clearCountdown]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }
    setPreference(activeProfile?.preference ?? 'regular');
    if (activeProfile?.department) {
      setDepartmentChoice(activeProfile.department);
    }
    setApiError('');
    setStepError('');
    setSaveChoice('ask');
    setProfileName(savedProfiles.length === 0 ? 'My Fit' : '');
  }, [open, activeProfile, savedProfiles.length, stopCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startCamera = useCallback(
    async (desiredFacing: CameraFacing = cameraFacing, explicitDeviceId?: string) => {
      setCameraError('');
      setApiError('');
      setStepError('');
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Live camera is unavailable in this browser. Please upload a photo instead.');
        return;
      }
      try {
        stopCamera();
        let stream: MediaStream;
        if (explicitDeviceId) {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              deviceId: { exact: explicitDeviceId },
              width: { ideal: 1080 },
              height: { ideal: 1440 },
            },
            audio: false,
          });
        } else {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: {
                facingMode: { ideal: desiredFacing },
                width: { ideal: 1080 },
                height: { ideal: 1440 },
              },
              audio: false,
            });
          } catch {
            // Fallback for desktop/single-camera devices that reject facingMode constraints
            stream = await navigator.mediaDevices.getUserMedia({
              video: { width: { ideal: 1080 }, height: { ideal: 1440 } },
              audio: false,
            });
          }
        }

        const track = stream.getVideoTracks()[0];
        const settings = track?.getSettings?.();
        const actualFacing: CameraFacing =
          settings?.facingMode === 'user'
            ? 'user'
            : settings?.facingMode === 'environment'
              ? 'environment'
              : desiredFacing;

        setCameraFacing(actualFacing);
        if (settings?.deviceId) {
          setActiveDeviceId(settings.deviceId);
        }
        // Rear camera should NEVER be mirrored; front camera defaults to unmirrored as well
        if (actualFacing === 'environment') {
          setMirrorPreview(false);
        }

        streamRef.current = stream;
        setCameraActive(true);

        // Enumerate available cameras so Flip works reliably even on devices without facingMode labels
        if (navigator.mediaDevices.enumerateDevices) {
          navigator.mediaDevices
            .enumerateDevices()
            .then((devices) => {
              const cams = devices.filter((d) => d.kind === 'videoinput');
              setVideoDevices(cams);
            })
            .catch(() => {});
        }

        window.setTimeout(() => {
          if (videoRef.current && streamRef.current) {
            videoRef.current.srcObject = streamRef.current;
            void videoRef.current.play().catch(() => {});
          }
        }, 60);
      } catch {
        setCameraError(
          'Camera permission was blocked or no camera was detected. Switch to Upload Photo to continue.'
        );
        setCameraActive(false);
      }
    },
    [cameraFacing, stopCamera]
  );

  const handleFlipCamera = () => {
    const nextFacing: CameraFacing = cameraFacing === 'environment' ? 'user' : 'environment';
    // If we have 2+ enumerated cameras and the current deviceId is known, prefer switching
    // directly by facingMode first, or cycle to the other deviceId when facingMode isn't reported
    if (videoDevices.length >= 2 && activeDeviceId) {
      const idx = videoDevices.findIndex((d) => d.deviceId === activeDeviceId);
      const nextDevice = videoDevices[(idx + 1) % videoDevices.length];
      const label = (nextDevice?.label || '').toLowerCase();
      const inferredFacing: CameraFacing =
        label.includes('back') || label.includes('rear') || label.includes('environment')
          ? 'environment'
          : label.includes('front') || label.includes('user') || label.includes('facetime')
            ? 'user'
            : nextFacing;
      setCameraFacing(inferredFacing);
      void startCamera(inferredFacing, nextDevice.deviceId);
      return;
    }
    setCameraFacing(nextFacing);
    void startCamera(nextFacing);
  };

  const cycleTimerOption = () => {
    const order: TimerOption[] = [0, 3, 5, 10];
    const next = order[(order.indexOf(timerSeconds) + 1) % order.length];
    setTimerSeconds(next);
  };

  const nextAngleForIndex = (count: number): 'front' | 'side' | 'full' => {
    if (count === 0) return 'front';
    if (count === 1) return 'side';
    return 'full';
  };

  const snapVideoFrameNow = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError('Camera is still warming up. Please try again in a second.');
      return;
    }
    const maxDim = 768;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Always capture un-mirrored true orientation for accurate analysis and natural display
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    const base64 = dataUrl.split(',')[1] ?? '';

    setPhotos((prev) => {
      if (prev.length >= 3) return prev;
      return [
        ...prev,
        {
          id: `cam_${Date.now().toString(36)}`,
          angle: nextAngleForIndex(prev.length),
          dataUrl,
          base64,
          mimeType: 'image/jpeg',
          width,
          height,
        },
      ];
    });
    setApiError('');
    setStepError('');
    stopCamera();
  }, [stopCamera]);

  const handleTriggerCapture = () => {
    if (countdown !== null) {
      clearCountdown();
      return;
    }
    if (timerSeconds === 0) {
      snapVideoFrameNow();
      return;
    }
    let remaining: number = timerSeconds;
    setCountdown(remaining);
    timerIntervalRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearCountdown();
        snapVideoFrameNow();
      } else {
        setCountdown(remaining);
      }
    }, 1000);
  };

  const handleAddPhotoFile = async (file: File | null, autoRefine = false) => {
    if (!file) return;
    setApiError('');
    setStepError('');
    try {
      const compressed = await compressImageToJpegBase64(file, 768);
      const nextPhoto: ScanPhotoItem = {
        id: `file_${Date.now().toString(36)}`,
        angle: nextAngleForIndex(photos.length),
        dataUrl: compressed.dataUrl,
        base64: compressed.base64,
        mimeType: compressed.mimeType,
        width: compressed.width,
        height: compressed.height,
      };
      const nextList = [...photos, nextPhoto].slice(0, 3);
      setPhotos(nextList);
      if (autoRefine && scanResult) {
        await runAiFitScan(nextList);
      }
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Could not load that image.');
    }
  };

  const handleRemovePhoto = (id: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
    lastEstimatedPhotoSigRef.current = '';
    setAiEstimatedHeightCm(null);
    setHeightEstimateNote('');
    setHeightEstimateConfidence(null);
    if (!heightEditedManuallyRef.current) {
      setHeightCm('');
      setHeightFt('');
      setHeightIn('');
    }
    if (photos.length <= 1) {
      setScanResult(null);
    }
  };

  const handleSwitchUnitSystem = (next: 'metric' | 'imperial') => {
    if (next === unitSystem) return;
    if (next === 'imperial') {
      const cm = Number.parseFloat(heightCm);
      if (Number.isFinite(cm) && cm > 0) {
        const totalIn = Math.round(cm / 2.54);
        setHeightFt(String(Math.floor(totalIn / 12)));
        setHeightIn(String(totalIn % 12));
      }
      const kg = Number.parseFloat(weightKg);
      if (Number.isFinite(kg) && kg > 0) {
        setWeightLbs(String(Math.round(kg * 2.20462)));
      }
    } else {
      const ft = Number.parseFloat(heightFt);
      const inches = Number.parseFloat(heightIn || '0');
      if (Number.isFinite(ft) && ft > 0 && Number.isFinite(inches)) {
        setHeightCm(String(Math.round((ft * 12 + inches) * 2.54)));
      }
      const lbs = Number.parseFloat(weightLbs);
      if (Number.isFinite(lbs) && lbs > 0) {
        setWeightKg(String(Math.round((lbs / 2.20462) * 2) / 2));
      }
    }
    setUnitSystem(next);
  };

  const applyEstimatedHeightValue = useCallback((cm: number) => {
    const rounded = Math.round(cm);
    setAiEstimatedHeightCm(rounded);
    if (!heightEditedManuallyRef.current) {
      setHeightCm(String(rounded));
      const totalIn = Math.round(rounded / 2.54);
      setHeightFt(String(Math.floor(totalIn / 12)));
      setHeightIn(String(totalIn % 12));
    }
  }, []);

  const estimateHeightFromPhotos = useCallback(
    async (photoList: ScanPhotoItem[]) => {
      if (photoList.length === 0) return;
      // Send only the single best front photo for instant latency & minimal token spend
      const primary = photoList.find((p) => p.angle === 'front') ?? photoList[0];
      const sig = `${primary.angle}:${primary.base64.slice(0, 96)}:${primary.base64.length}`;
      if (lastEstimatedPhotoSigRef.current === sig && (aiEstimatedHeightCm !== null || heightEstimateNote.length > 0)) {
        return;
      }

      const cached = heightEstimateCacheRef.current.get(sig);
      if (cached) {
        lastEstimatedPhotoSigRef.current = sig;
        setHeightEstimateConfidence(cached.confidence);
        setHeightEstimateNote(cached.note);
        if (cached.estimated_height_cm !== null) {
          applyEstimatedHeightValue(cached.estimated_height_cm);
        } else {
          setAiEstimatedHeightCm(null);
        }
        return;
      }

      lastEstimatedPhotoSigRef.current = sig;
      setIsEstimatingHeight(true);
      try {
        const res = await fetch('/api/ai-estimate-height', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            images: [
              {
                imageBase64: primary.base64,
                mimeType: primary.mimeType,
                angle: primary.angle,
              },
            ],
          }),
        });
        const rawText = await res.text();
        let data: {
          ok?: boolean;
          estimated_height_cm?: number | null;
          detected_department?: ShopperDepartment;
          confidence?: 'high' | 'medium' | 'low';
          note?: string;
        } = {};
        try {
          data = rawText ? (JSON.parse(rawText) as typeof data) : {};
        } catch {
          return;
        }
        if (res.ok && data.ok) {
          const dept = data.detected_department ?? 'Unisex';
          const est = typeof data.estimated_height_cm === 'number' ? data.estimated_height_cm : null;
          const conf = data.confidence ?? 'medium';
          const note = data.note ?? '';
          heightEstimateCacheRef.current.set(sig, {
            estimated_height_cm: est,
            detected_department: dept,
            confidence: conf,
            note,
          });
          setHeightEstimateConfidence(conf);
          setHeightEstimateNote(note);
          if (est !== null) {
            applyEstimatedHeightValue(est);
            triggerHaptic('lock');
          } else {
            setAiEstimatedHeightCm(null);
          }
        }
      } catch {
        // Silent fallback: user can still enter height manually
      } finally {
        setIsEstimatingHeight(false);
      }
    },
    [aiEstimatedHeightCm, heightEstimateNote, applyEstimatedHeightValue]
  );

  // Eagerly estimate height in the background as soon as a photo is added (0 ms wait on Step 2)
  useEffect(() => {
    if (open && !scanResult && photos.length > 0 && (step === 1 || step === 2)) {
      void estimateHeightFromPhotos(photos);
    }
  }, [open, step, scanResult, photos, estimateHeightFromPhotos]);

  const getParsedHeightAndWeight = () => {
    let parsedHeight: number | null = null;
    if (unitSystem === 'imperial') {
      const hasImperial = heightFt.trim().length > 0 || heightIn.trim().length > 0;
      if (hasImperial) {
        const ft = Number.parseFloat(heightFt || '0');
        const inches = Number.parseFloat(heightIn || '0');
        parsedHeight = Math.round((ft * 12 + inches) * 2.54 * 10) / 10;
      }
    } else if (heightCm.trim().length > 0) {
      parsedHeight = Number.parseFloat(heightCm);
    }

    const parsedWeight =
      unitSystem === 'imperial'
        ? weightLbs.trim()
          ? Math.round((Number.parseFloat(weightLbs) / 2.20462) * 10) / 10
          : null
        : weightKg.trim()
          ? Number.parseFloat(weightKg)
          : null;

    return { parsedHeight, parsedWeight };
  };

  const handleNextStep = () => {
    setStepError('');
    if (step === 1) {
      if (photos.length === 0) {
        setStepError('Add or take at least one photo first.');
        return;
      }
      stopCamera();
      triggerHaptic('tap');
      runViewTransition(() => setStep(2));
      return;
    }
    if (step === 2) {
      const { parsedHeight, parsedWeight } = getParsedHeightAndWeight();
      if (
        parsedHeight !== null &&
        (!Number.isFinite(parsedHeight) || parsedHeight < 120 || parsedHeight > 230)
      ) {
        setStepError(
          unitSystem === 'imperial'
            ? 'Please enter a height between 4 ft 0 in and 7 ft 6 in (or leave blank for AI).'
            : 'Please enter a height between 120 cm and 230 cm (or leave blank for AI).'
        );
        return;
      }
      if (
        parsedWeight !== null &&
        (!Number.isFinite(parsedWeight) || parsedWeight < 30 || parsedWeight > 220)
      ) {
        setStepError(
          unitSystem === 'imperial'
            ? 'Weight should be between 66 lbs and 485 lbs (or leave blank).'
            : 'Weight should be between 30 kg and 220 kg (or leave blank).'
        );
        return;
      }
      triggerHaptic('tap');
      runViewTransition(() => setStep(3));
    }
  };

  const scanCacheRef = useRef<Map<string, AiFitScanResult>>(new Map());
  const debouncerRef = useRef(createRequestDebouncer(1200));
  const scanAbortRef = useRef<AbortController | null>(null);

  const runAiFitScan = async (photoList: ScanPhotoItem[]) => {
    setApiError('');
    setStepError('');
    const { parsedHeight, parsedWeight } = getParsedHeightAndWeight();

    if (
      parsedHeight !== null &&
      (!Number.isFinite(parsedHeight) || parsedHeight < 120 || parsedHeight > 230)
    ) {
      setApiError('Enter a valid height between 120 cm and 230 cm, or leave it blank for AI estimation.');
      return;
    }
    if (photoList.length === 0) {
      setApiError('Upload or capture at least one photo first.');
      return;
    }

    if (isAnalyzing || !debouncerRef.current.canFire()) {
      return;
    }
    debouncerRef.current.markFired();

    const cacheKey = JSON.stringify({
      height: parsedHeight,
      weight: parsedWeight,
      dept: departmentChoice,
      pref: preference,
      photos: photoList.map((p) => `${p.angle}:${p.base64.slice(0, 120)}:${p.base64.length}`).join('|'),
    });

    if (scanCacheRef.current.has(cacheKey)) {
      const cached = scanCacheRef.current.get(cacheKey)!;
      triggerHaptic('lock');
      runViewTransition(() => {
        setScanResult(cached);
        setResolvedDepartment(
          departmentChoice === 'Auto' ? cached.detected_department : departmentChoice
        );
        setEditChest(String(cached.chest_cm));
        setEditWaist(String(cached.waist_cm));
        setEditHips(String(cached.hips_cm));
        setEditInseam(String(cached.inseam_cm));
        setSaveChoice('ask');
      });
      return;
    }

    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;

    triggerHaptic('tap');
    setIsAnalyzing(true);
    try {
      const response = await fetch('/api/ai-fit-scan', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: photoList.map((p) => ({
            imageBase64: p.base64,
            mimeType: p.mimeType,
            angle: p.angle,
            width: p.width,
            height: p.height,
          })),
          heightCm: parsedHeight,
          weightKg: parsedWeight,
          department: departmentChoice,
          preference,
          fitFeedbackHistory: activeProfile?.fit_feedback?.slice(0, 6),
        }),
      });

      const rawText = await response.text();
      let payload: {
        ok?: boolean;
        scan?: AiFitScanResult;
        error?: string;
      } = {};
      try {
        payload = rawText ? (JSON.parse(rawText) as typeof payload) : {};
      } catch {
        throw new Error(
          response.status === 404
            ? 'AI Fit Scan service is not available on this deployment yet. Please try again after redeploying.'
            : response.status === 413
              ? 'Your photo payload is too large. Please try a smaller photo.'
              : 'APTUM AI could not reach the analysis service right now. Please try again.'
        );
      }

      if (!response.ok || !payload.ok || !payload.scan) {
        throw new Error(payload.error || 'APTUM AI could not analyze this photo right now.');
      }

      scanCacheRef.current.set(cacheKey, payload.scan);
      triggerHaptic(payload.scan.photo_usable ? 'lock' : 'warning');
      runViewTransition(() => {
        setScanResult(payload.scan!);
        setResolvedDepartment(
          departmentChoice === 'Auto' ? payload.scan!.detected_department : departmentChoice
        );
        setEditChest(String(payload.scan!.chest_cm));
        setEditWaist(String(payload.scan!.waist_cm));
        setEditHips(String(payload.scan!.hips_cm));
        setEditInseam(String(payload.scan!.inseam_cm));
        setSaveChoice('ask');
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      triggerHaptic('warning');
      setApiError(
        err instanceof Error ? err.message : 'Unable to reach APTUM AI right now. Please try again.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const resolvedStyleAdvice: FrameStyleAdvice | null = useMemo(() => {
    if (!scanResult || !scanResult.photo_usable) return null;
    if (
      scanResult.style_advice &&
      scanResult.style_advice.best_top_cuts?.length > 0 &&
      scanResult.style_advice.best_bottom_cuts?.length > 0
    ) {
      return scanResult.style_advice;
    }
    return buildFrameStyleAdvice(
      inferSomatotypeFromBuild(scanResult.detected_build),
      resolvedDepartment,
      scanResult.estimated_height_cm || 170
    );
  }, [scanResult, resolvedDepartment]);

  const liveCandidateProfile: FitProfile | null = useMemo(() => {
    if (!scanResult || !scanResult.photo_usable) return null;
    const toNum = (v: string, fallback: number) => {
      const n = Number.parseFloat(v);
      return Number.isFinite(n) && n > 0 ? n : fallback;
    };
    return {
      profile_id:
        saveChoice === 'update_active' && activeProfile
          ? activeProfile.profile_id
          : `ai_${Date.now().toString(36)}`,
      name:
        profileName.trim() ||
        (saveChoice === 'update_active' && activeProfile?.name
          ? activeProfile.name
          : savedProfiles.length === 0
            ? 'My Fit'
            : `${resolvedDepartment} Fit`),
      department: resolvedDepartment,
      chest_cm: toNum(editChest, scanResult.chest_cm),
      waist_cm: toNum(editWaist, scanResult.waist_cm),
      hips_cm: toNum(editHips, scanResult.hips_cm),
      inseam_cm: toNum(editInseam, scanResult.inseam_cm),
      height_cm: scanResult.estimated_height_cm || null,
      shoulder_width_cm: scanResult.shoulder_width_cm || undefined,
      preference,
      detected_build: scanResult.detected_build,
      frame_somatotype: inferSomatotypeFromBuild(scanResult.detected_build),
      style_advice: resolvedStyleAdvice ?? undefined,
      fit_feedback:
        saveChoice === 'update_active' && activeProfile ? activeProfile.fit_feedback : undefined,
      updated_at: new Date().toISOString(),
      local_only_consent: true,
    };
  }, [
    scanResult,
    saveChoice,
    activeProfile,
    profileName,
    savedProfiles.length,
    resolvedDepartment,
    editChest,
    editWaist,
    editHips,
    editInseam,
    preference,
    resolvedStyleAdvice,
  ]);

  const brandPassport = useMemo(() => {
    if (!liveCandidateProfile) return [];

    const officialBodyCharts = charts.filter(
      (c) =>
        c.measurement_type === 'body' &&
        (c.verification_status === 'verified_official' ||
          c.verification_status === 'retailer_supplied' ||
          c.verification_status === 'licensed')
    );

    const matchesCategory = (c: SizeChart) =>
      !c.applicable_categories ||
      c.applicable_categories.length === 0 ||
      c.applicable_categories.some((cat) => cat.toLowerCase() === passportCategory.toLowerCase());

    const entries = brands
      .map((brand) => {
        const brandCharts = officialBodyCharts.filter((c) => c.brand_id === brand.brand_id);
        const catCharts = brandCharts.filter(matchesCategory);
        const pool = catCharts.length > 0 ? catCharts : brandCharts;
        const exactDeptChart = pool.find((c) => c.gender_context === resolvedDepartment);
        const unisexChart = pool.find((c) => c.gender_context === 'Unisex');
        const fallbackChart = resolvedDepartment === 'Unisex' ? pool[0] : undefined;
        const chosen = exactDeptChart ?? unisexChart ?? fallbackChart ?? null;

        if (!chosen) return null;

        const outcome = compareBodyProfileToChart(
          chosen,
          measurements,
          liveCandidateProfile,
          passportCategory
        );

        let displaySize = outcome.recommended_size ?? null;
        let cutGuidance = 'Outside chart range';

        if (outcome.status === 'matched' && outcome.recommended_size) {
          const baseIdx = outcome.rows.findIndex((r) => r.size_label === outcome.recommended_size);
          const baseRow = baseIdx >= 0 ? outcome.rows[baseIdx] : null;
          const smallerRow = baseIdx > 0 ? outcome.rows[baseIdx - 1] : null;
          const largerRow =
            baseIdx >= 0 && baseIdx < outcome.rows.length - 1 ? outcome.rows[baseIdx + 1] : null;

          // Negative delta means chart midpoint is smaller than user's body (snugger fit)
          const primaryDelta =
            passportCategory === 'Tops'
              ? (baseRow?.chest_delta_cm ?? baseRow?.waist_delta_cm ?? null)
              : (baseRow?.waist_delta_cm ?? baseRow?.hips_delta_cm ?? null);

          const baseShort = splitSizeLabel(outcome.recommended_size).primary;

          if (passportCut === 'regular') {
            displaySize = outcome.recommended_size;
            cutGuidance = outcome.between_sizes_note
              ? 'Between sizes · size up for extra ease'
              : 'True to size for regular cuts';
          } else if (passportCut === 'slim') {
            if (
              largerRow &&
              ((primaryDelta !== null && primaryDelta <= -0.5) ||
                liveCandidateProfile.preference === 'relaxed' ||
                liveCandidateProfile.preference === 'oversized')
            ) {
              displaySize = largerRow.size_label;
              cutGuidance = `Sized up from ${baseShort} for slim cuts`;
            } else if (
              largerRow &&
              primaryDelta !== null &&
              primaryDelta <= 1.2 &&
              liveCandidateProfile.preference !== 'fitted'
            ) {
              displaySize = outcome.recommended_size;
              cutGuidance = `Snug fit · or ${splitSizeLabel(largerRow.size_label).primary} for breathing room`;
            } else {
              displaySize = outcome.recommended_size;
              cutGuidance = 'True to size for slim cuts';
            }
          } else {
            // oversized / boxy cut
            if (
              smallerRow &&
              (liveCandidateProfile.preference === 'fitted' ||
                (primaryDelta !== null &&
                  primaryDelta >= 1.5 &&
                  liveCandidateProfile.preference === 'regular'))
            ) {
              displaySize = smallerRow.size_label;
              cutGuidance = `Sized down from ${baseShort} for a cleaner line`;
            } else if (smallerRow) {
              displaySize = outcome.recommended_size;
              cutGuidance = `Relaxed drape · or ${splitSizeLabel(smallerRow.size_label).primary} neater`;
            } else {
              displaySize = outcome.recommended_size;
              cutGuidance = 'True to size for relaxed drape';
            }
          }
        }

        const parsedSize = displaySize ? splitSizeLabel(displaySize) : null;
        const popularRank = POPULAR_BRAND_ORDER.indexOf(brand.name);

        return {
          brandName: brand.name,
          status: outcome.status,
          primarySize: parsedSize?.primary ?? null,
          secondarySize: parsedSize?.secondary ?? null,
          note: cutGuidance,
          popularRank: popularRank === -1 ? 999 : popularRank,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

    return entries.sort((a, b) => {
      if (a.popularRank !== b.popularRank) return a.popularRank - b.popularRank;
      return a.brandName.localeCompare(b.brandName);
    });
  }, [
    brands,
    charts,
    measurements,
    liveCandidateProfile,
    resolvedDepartment,
    passportCategory,
    passportCut,
  ]);

  const visibleBrandPassport = useMemo(() => {
    const q = brandSearch.trim().toLowerCase();
    if (q) {
      return brandPassport.filter((entry) => entry.brandName.toLowerCase().includes(q));
    }
    return showAllBrands ? brandPassport : brandPassport.slice(0, 6);
  }, [brandPassport, brandSearch, showAllBrands]);

  const handleResetScan = () => {
    stopCamera();
    setScanResult(null);
    setPhotos([]);
    setHeightCm('');
    setHeightFt('');
    setHeightIn('');
    setWeightKg('');
    setWeightLbs('');
    setAiEstimatedHeightCm(null);
    setHeightEditedManually(false);
    heightEditedManuallyRef.current = false;
    lastEstimatedPhotoSigRef.current = '';
    setHeightEstimateNote('');
    setHeightEstimateConfidence(null);
    setBrandSearch('');
    setShowAllBrands(false);
    setShowMeasurementsEditor(false);
    setOpenResultPanel(null);
    setPassportCut('regular');
    setStep(1);
    setApiError('');
    setStepError('');
    setSaveChoice('ask');
  };

  const hasManualEdits = useMemo(() => {
    if (!scanResult || !scanResult.photo_usable) return false;
    const diff = (val: string, base: number) => {
      const n = Number.parseFloat(val);
      return Number.isFinite(n) && Math.abs(n - base) >= 0.25;
    };
    return (
      diff(editChest, scanResult.chest_cm) ||
      diff(editWaist, scanResult.waist_cm) ||
      diff(editHips, scanResult.hips_cm) ||
      diff(editInseam, scanResult.inseam_cm)
    );
  }, [scanResult, editChest, editWaist, editHips, editInseam]);

  const handleConfirmSave = (mode: 'save_new' | 'update_active' | 'session_only') => {
    if (!liveCandidateProfile) return;
    const finalProfile: FitProfile = {
      ...liveCandidateProfile,
      profile_id:
        mode === 'update_active' && activeProfile
          ? activeProfile.profile_id
          : `ai_${Date.now().toString(36)}`,
      fit_feedback:
        mode === 'update_active' && activeProfile?.fit_feedback
          ? activeProfile.fit_feedback
          : undefined,
      name:
        mode === 'session_only'
          ? 'Guest Scan'
          : profileName.trim() ||
            (mode === 'update_active' && activeProfile?.name
              ? activeProfile.name
              : savedProfiles.length === 0
                ? 'My Fit'
                : `Friend (${resolvedDepartment})`),
    };
    triggerHaptic('success');
    onSaveProfile(finalProfile, mode);
    onClose();
  };

  if (!open) return null;

  const parsedHeightNum = Number.parseFloat(heightCm);
  const imperialHeight = cmToFeetInches(parsedHeightNum);
  const primaryPhoto = photos[0] ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-[3px]"
      onClick={() => {
        stopCamera();
        onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-fit-scan-title"
        onClick={(e) => e.stopPropagation()}
        className={`my-auto flex max-h-[92vh] w-full flex-col overflow-hidden rounded-xl border border-[#23232c] bg-[#0e0e12] shadow-2xl ${
          scanResult ? 'max-w-3xl' : 'max-w-xl'
        }`}
      >
        {/* Clean Compact Header with Step Indicator */}
        <div className="border-b border-[#23232c] bg-[#0e0e13] px-6 py-4 text-white">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#60a5fa]">
                {scanResult ? 'Scan Complete' : `Step ${step} of 3 · ${STEP_LABELS[step]}`}
              </p>
              <h2
                id="ai-fit-scan-title"
                className="mt-0.5 font-display text-2xl font-medium tracking-[-0.02em] text-[#f5f5f7]"
              >
                {scanResult
                  ? 'Your AI Fit Profile'
                  : step === 1
                    ? 'Add a front-facing photo'
                    : step === 2
                      ? 'Your height & weight'
                      : 'How do you prefer clothes to fit?'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              aria-label="Close AI Fit Scan"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#272732] bg-[#16161d] text-[#f5f5f7] transition-colors hover:border-[#60a5fa]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {!scanResult && (
            <div className="mt-3 grid grid-cols-3 gap-1.5" aria-hidden="true">
              {([1, 2, 3] as WizardStep[]).map((s) => (
                <div
                  key={s}
                  className={`h-1 rounded-full transition-colors ${
                    s <= step ? 'bg-[#3b82f6]' : 'bg-[#23232c]'
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="relative overflow-y-auto p-6">
          {!scanResult ? (
            isAnalyzing ? (
              <div className="aptum-panel-enter flex min-h-[340px] flex-col items-center justify-center rounded-xl border border-[#23232c] bg-[#121217] px-6 py-12">
                <RadialScanPulse
                  size="lg"
                  label={analysisStages[analysisStageIdx]}
                  sublabel="Locking body proportions and normalizing across 42+ official brand charts."
                />
              </div>
            ) : (
            <div className="aptum-panel-enter space-y-5">
              {/* STEP 1: PHOTO CAPTURE OR UPLOAD */}
              {step === 1 && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 rounded-md border border-[#3b82f6]/30 bg-[#3b82f6]/10 px-3 py-2 text-[11px] text-[#93c5fd]">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#60a5fa]" />
                    <span>Photos aren&apos;t saved or stored—processed only for your fit check.</span>
                  </div>

                  <div className="flex rounded-lg border border-[#23232c] bg-[#121217] p-1 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        stopCamera();
                        setCaptureTab('upload');
                      }}
                      className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-2.5 transition-colors ${
                        captureTab === 'upload'
                          ? 'bg-white text-[#09090b]'
                          : 'text-[#a1a1aa] hover:text-[#f5f5f7]'
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload Photo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCaptureTab('camera');
                        if (!cameraActive && photos.length < 3) {
                          void startCamera('environment');
                        }
                      }}
                      className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-2.5 transition-colors ${
                        captureTab === 'camera'
                          ? 'bg-white text-[#09090b]'
                          : 'text-[#a1a1aa] hover:text-[#f5f5f7]'
                      }`}
                    >
                      <Video className="h-3.5 w-3.5" />
                      <span>Use Camera</span>
                    </button>
                  </div>

                  {/* Camera / Photo Preview Area */}
                  <div className="relative flex aspect-[3/4] max-h-[380px] w-full flex-col items-center justify-center overflow-hidden rounded-lg border border-dashed border-[#323240] bg-[#121217]">
                    {cameraActive ? (
                      <div className="relative h-full w-full bg-[#09090b]">
                        <video
                          ref={videoRef}
                          playsInline
                          muted
                          className={`h-full w-full object-cover ${
                            mirrorPreview && cameraFacing === 'user' ? '-scale-x-100' : ''
                          }`}
                        />

                        {/* Subtle full-body alignment frame */}
                        <div className="pointer-events-none absolute inset-x-10 inset-y-6 rounded-lg border border-dashed border-white/40" />

                        {/* Top Camera Controls: Flip Rear/Front + Timer + Optional Mirror */}
                        <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={handleFlipCamera}
                            className="inline-flex items-center gap-1.5 rounded-md bg-[#09090b]/85 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm hover:bg-[#09090b]"
                          >
                            <SwitchCamera className="h-3.5 w-3.5 text-[#60a5fa]" />
                            <span>
                              {cameraFacing === 'environment' ? 'Back camera' : 'Front camera'} · Flip
                            </span>
                          </button>

                          <div className="flex items-center gap-1.5">
                            {cameraFacing === 'user' && (
                              <button
                                type="button"
                                onClick={() => setMirrorPreview((m) => !m)}
                                title="Toggle preview mirror (saved photo is always normal)"
                                className="inline-flex items-center gap-1 rounded-md bg-[#09090b]/85 px-2.5 py-1.5 text-xs font-medium text-white backdrop-blur-sm hover:bg-[#09090b]"
                              >
                                <FlipHorizontal2 className="h-3.5 w-3.5" />
                                <span>{mirrorPreview ? 'Mirrored' : 'Normal'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={cycleTimerOption}
                              className="inline-flex items-center gap-1 rounded-md bg-[#09090b]/85 px-2.5 py-1.5 text-xs font-semibold text-white backdrop-blur-sm hover:bg-[#09090b]"
                            >
                              <Timer className="h-3.5 w-3.5 text-[#60a5fa]" />
                              <span>{timerSeconds === 0 ? 'Timer Off' : `${timerSeconds}s`}</span>
                            </button>
                          </div>
                        </div>

                        {/* Countdown Overlay */}
                        {countdown !== null && (
                          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/55">
                            <span className="font-display text-7xl font-bold text-white drop-shadow-lg tabular-nums">
                              {countdown}
                            </span>
                            <span className="mt-2 text-xs font-semibold text-[#60a5fa]">
                              Step back into frame…
                            </span>
                          </div>
                        )}

                        {/* Capture Shutter Button */}
                        <div className="absolute inset-x-0 bottom-4 flex justify-center">
                          <button
                            type="button"
                            onClick={handleTriggerCapture}
                            className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-[#09090b] shadow-lg transition-colors hover:bg-[#e4e4e7]"
                          >
                            <Camera className="h-4 w-4" />
                            <span>
                              {countdown !== null
                                ? 'Cancel timer'
                                : timerSeconds > 0
                                  ? `Start ${timerSeconds}s Timer`
                                  : photos.length === 0
                                    ? 'Take Photo'
                                    : 'Take Side Photo'}
                            </span>
                          </button>
                        </div>
                      </div>
                    ) : primaryPhoto ? (
                      <>
                        <img
                          src={primaryPhoto.dataUrl}
                          alt="Selected fit scan photo"
                          className="h-full w-full bg-[#16171b] object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(primaryPhoto.id)}
                          className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-md bg-[#09090b]/90 px-3 py-1.5 text-xs font-semibold text-[#f5f5f7] hover:bg-[#09090b]"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Replace</span>
                        </button>
                      </>
                    ) : captureTab === 'camera' ? (
                      <div className="flex flex-col items-center px-6 text-center">
                        <Camera className="h-8 w-8 text-[#60a5fa]" />
                        <p className="mt-3 text-sm font-semibold text-[#f5f5f7]">
                          Ready for full-body photo
                        </p>
                        {cameraError ? (
                          <p className="mt-2 max-w-xs text-xs leading-relaxed text-[#f87171]">
                            {cameraError}
                          </p>
                        ) : (
                          <p className="mt-1.5 max-w-xs text-xs text-[#a1a1aa]">
                            Uses your back camera by default. You can flip to front camera or turn on a 5s/10s self-timer.
                          </p>
                        )}
                        <p className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#93c5fd]">
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                          Photos are taken for fit profile extraction and are immediately deleted.
                        </p>
                        <button
                          type="button"
                          onClick={() => void startCamera('environment')}
                          className="mt-3 rounded-md bg-white px-4 py-2 text-xs font-semibold text-[#09090b] hover:bg-[#e4e4e7]"
                        >
                          Open Camera
                        </button>
                      </div>
                    ) : (
                      <label className="flex h-full w-full cursor-pointer flex-col items-center justify-center px-6 text-center hover:bg-[#16161d]">
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="sr-only"
                          onChange={(e) => {
                            void handleAddPhotoFile(e.target.files?.[0] ?? null, false);
                            e.target.value = '';
                          }}
                        />
                        <div className="grid h-12 w-12 place-items-center rounded-full bg-[#3b82f6]/15 text-[#60a5fa]">
                          <Upload className="h-5 w-5" />
                        </div>
                        <p className="mt-3 text-sm font-semibold text-[#f5f5f7]">
                          Upload 1 standing photo
                        </p>
                        <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#a1a1aa]">
                          Stand straight in everyday fitted clothes. A full-body shot works best.
                        </p>
                        <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#93c5fd]">
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                          Photos are taken for fit profile extraction and are immediately deleted.
                        </p>
                        <span className="mt-3 rounded-md border border-[#23232c] bg-[#0e0e13] px-4 py-2 text-xs font-semibold text-[#f5f5f7]">
                          Choose Photo
                        </span>
                      </label>
                    )}
                  </div>

                  {/* Optional Side Photo Tray once 1st photo is ready */}
                  {photos.length > 0 && !cameraActive && (
                    <div className="flex items-center gap-2.5 rounded-lg border border-[#23232c] bg-[#121217] p-2.5">
                      {photos.map((item, idx) => (
                        <div
                          key={item.id}
                          className="relative h-14 w-12 shrink-0 overflow-hidden rounded border border-[#23232c] bg-[#16171b]"
                        >
                          <img
                            src={item.dataUrl}
                            alt={`Photo ${idx + 1} (${item.angle})`}
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute inset-x-0 bottom-0 bg-[#09090b]/85 text-center text-[9px] font-semibold uppercase text-white">
                            {item.angle}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemovePhoto(item.id)}
                            aria-label={`Remove photo ${idx + 1}`}
                            className="absolute right-0.5 top-0.5 grid h-4 w-4 place-items-center rounded-full bg-[#09090b]/85 text-white hover:bg-[#dc2626]"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      ))}
                      {photos.length < 3 && (
                        <div className="flex flex-1 flex-wrap items-center justify-between gap-2 pl-1 text-xs">
                          <span className="text-[#a1a1aa]">
                            {photos.length === 1
                              ? 'Add a side photo for tighter accuracy (optional)'
                              : 'Add 1 more photo (optional)'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#23232c] bg-[#0e0e13] px-2.5 py-1.5 font-semibold text-[#f5f5f7] hover:border-[#60a5fa]">
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="sr-only"
                                onChange={(e) => {
                                  void handleAddPhotoFile(e.target.files?.[0] ?? null, false);
                                  e.target.value = '';
                                }}
                              />
                              <Plus className="h-3 w-3 text-[#60a5fa]" />
                              <span>Upload</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                setCaptureTab('camera');
                                void startCamera('environment');
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-[#23232c] bg-[#121217] px-2.5 py-1.5 font-semibold text-[#f5f5f7] hover:border-[#60a5fa]"
                            >
                              <Camera className="h-3 w-3 text-[#60a5fa]" />
                              <span>Camera</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* STEP 2: DEPARTMENT, HEIGHT & WEIGHT */}
              {step === 2 && (
                <div className="space-y-5">
                  <div>
                    <p className="text-xs font-semibold text-[#f5f5f7]">Department</p>
                    <p className="mt-0.5 text-xs text-[#a1a1aa]">
                      Chooses which brand size charts we match you against.
                    </p>
                    <div className="mt-2.5 grid grid-cols-4 gap-2">
                      {(
                        [
                          { id: 'Men', label: 'Men' },
                          { id: 'Women', label: 'Women' },
                          { id: 'Unisex', label: 'Unisex' },
                          { id: 'Auto', label: 'Auto' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setDepartmentChoice(opt.id)}
                          className={`rounded-lg border py-3 text-sm font-semibold transition-colors ${
                            departmentChoice === opt.id
                              ? 'border-white bg-white text-[#09090b]'
                              : 'border-[#23232c] bg-[#121217] text-[#f5f5f7] hover:border-[#60a5fa]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-[#23232c] pt-5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-[#f5f5f7]">Your height &amp; weight</p>
                        <p className="mt-0.5 text-xs text-[#a1a1aa]">
                          Height is estimated from your photo—edit if needed. Weight is optional.
                        </p>
                      </div>
                      <div className="inline-flex shrink-0 rounded-md border border-[#23232c] bg-[#121217] p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => handleSwitchUnitSystem('metric')}
                          className={`rounded px-2.5 py-1 font-mono font-semibold transition-colors ${
                            unitSystem === 'metric'
                              ? 'bg-white text-[#09090b]'
                              : 'text-[#a1a1aa] hover:text-[#f5f5f7]'
                          }`}
                        >
                          cm / kg
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSwitchUnitSystem('imperial')}
                          className={`rounded px-2.5 py-1 font-mono font-semibold transition-colors ${
                            unitSystem === 'imperial'
                              ? 'bg-white text-[#09090b]'
                              : 'text-[#a1a1aa] hover:text-[#f5f5f7]'
                          }`}
                        >
                          ft / lbs
                        </button>
                      </div>
                    </div>

                    {/* Live AI Height Estimation Status Banner */}
                    {isEstimatingHeight ? (
                      <div className="mt-3 flex items-center gap-2.5 rounded-lg border border-[#3b82f6]/35 bg-[#3b82f6]/10 px-3 py-2 text-xs text-[#93c5fd]">
                        <RadialScanPulse size="sm" />
                        <span>Checking your height…</span>
                      </div>
                    ) : aiEstimatedHeightCm !== null ? (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3b82f6]/30 bg-[#3b82f6]/8 px-3 py-2 text-xs">
                        <span className="text-[#c7d9f8]">
                          <Sparkles className="mr-1.5 inline h-3.5 w-3.5 text-[#60a5fa]" />
                          Estimated{' '}
                          <strong className="font-mono text-white">{aiEstimatedHeightCm} cm</strong>
                          {heightEstimateConfidence === 'high' ? ' (reference matched)' : ''}
                          {heightEstimateNote ? ` — ${heightEstimateNote}` : ' — edit below if needed.'}
                        </span>
                        {heightEditedManually && (
                          <button
                            type="button"
                            onClick={() => {
                              setHeightEditedManually(false);
                              heightEditedManuallyRef.current = false;
                              applyEstimatedHeightValue(aiEstimatedHeightCm);
                            }}
                            className="shrink-0 font-semibold text-[#60a5fa] underline underline-offset-2 hover:text-white"
                          >
                            Use AI estimate
                          </button>
                        )}
                      </div>
                    ) : heightEstimateNote ? (
                      <div className="mt-3 rounded-lg border border-[#2a2a36] bg-[#14141b] px-3 py-2 text-xs text-[#c4c4cf]">
                        {heightEstimateNote}
                      </div>
                    ) : null}

                    {unitSystem === 'metric' ? (
                      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#f5f5f7]">
                          <span>
                            Height (cm){' '}
                            <span className="font-normal text-[#a1a1aa]">
                              · {aiEstimatedHeightCm && !heightEditedManually ? 'AI estimate · edit if needed' : 'edit if needed'}
                            </span>
                          </span>
                          <div className="relative">
                            <input
                              type="number"
                              min={120}
                              max={230}
                              step={1}
                              value={heightCm}
                              onChange={(e) => {
                                setHeightEditedManually(true);
                                heightEditedManuallyRef.current = true;
                                setHeightCm(e.target.value);
                              }}
                              placeholder={isEstimatingHeight ? 'Estimating…' : 'Enter height'}
                              className="h-12 w-full rounded-lg border border-[#23232c] bg-[#121217] px-3.5 pr-16 font-mono text-base font-medium tabular-nums focus:border-[#3b82f6]/60 focus:outline-none"
                            />
                            {imperialHeight && (
                              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 font-mono text-xs text-[#a1a1aa]">
                                {imperialHeight}
                              </span>
                            )}
                          </div>
                        </label>

                        <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#f5f5f7]">
                          <span>
                            Weight (kg){' '}
                            <span className="font-normal text-[#a1a1aa]">· optional</span>
                          </span>
                          <input
                            type="number"
                            min={30}
                            max={220}
                            step={0.5}
                            value={weightKg}
                            onChange={(e) => setWeightKg(e.target.value)}
                            placeholder="Enter your weight"
                            className="h-12 w-full rounded-lg border border-[#23232c] bg-[#121217] px-3.5 font-mono text-base font-medium tabular-nums focus:border-[#3b82f6]/60 focus:outline-none"
                          />
                        </label>
                      </div>
                    ) : (
                      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5 text-xs font-semibold text-[#f5f5f7]">
                          <span>
                            Height (ft / in){' '}
                            <span className="font-normal text-[#a1a1aa]">
                              · {aiEstimatedHeightCm && !heightEditedManually ? 'AI estimate · edit if needed' : 'edit if needed'}
                            </span>
                          </span>
                          <div className="grid grid-cols-2 gap-2">
                            <div className="relative">
                              <input
                                type="number"
                                aria-label="Height feet"
                                min={4}
                                max={7}
                                step={1}
                                value={heightFt}
                                placeholder={isEstimatingHeight ? '…' : 'ft'}
                                onChange={(e) => {
                                  setHeightEditedManually(true);
                                  heightEditedManuallyRef.current = true;
                                  setHeightFt(e.target.value);
                                }}
                                className="h-12 w-full rounded-lg border border-[#23232c] bg-[#121217] px-3 pr-9 font-mono text-base font-medium tabular-nums focus:border-[#3b82f6]/60 focus:outline-none"
                              />
                              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs text-[#a1a1aa]">
                                ft
                              </span>
                            </div>
                            <div className="relative">
                              <input
                                type="number"
                                aria-label="Height inches"
                                min={0}
                                max={11}
                                step={1}
                                value={heightIn}
                                placeholder={isEstimatingHeight ? '…' : 'in'}
                                onChange={(e) => {
                                  setHeightEditedManually(true);
                                  heightEditedManuallyRef.current = true;
                                  setHeightIn(e.target.value);
                                }}
                                className="h-12 w-full rounded-lg border border-[#23232c] bg-[#121217] px-3 pr-9 font-mono text-base font-medium tabular-nums focus:border-[#3b82f6]/60 focus:outline-none"
                              />
                              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs text-[#a1a1aa]">
                                in
                              </span>
                            </div>
                          </div>
                        </div>

                        <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#f5f5f7]">
                          <span>
                            Weight (lbs){' '}
                            <span className="font-normal text-[#a1a1aa]">· optional</span>
                          </span>
                          <input
                            type="number"
                            min={66}
                            max={485}
                            step={1}
                            value={weightLbs}
                            onChange={(e) => setWeightLbs(e.target.value)}
                            placeholder="Enter your weight"
                            className="h-12 w-full rounded-lg border border-[#23232c] bg-[#121217] px-3.5 font-mono text-base font-medium tabular-nums focus:border-[#3b82f6]/60 focus:outline-none"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 3: FIT PREFERENCE (Body build is analyzed automatically by AI) */}
              {step === 3 && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 rounded-md border border-[#3b82f6]/25 bg-[#3b82f6]/8 px-3 py-2 text-xs text-[#a9c8f7]">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#60a5fa]" />
                    <span>APTUM AI analyzes your body build and frame automatically from your photo.</span>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {FIT_PREFERENCE_OPTIONS.map((pref) => {
                      const isSelected = preference === pref.id;
                      return (
                        <button
                          key={pref.id}
                          type="button"
                          onClick={() => {
                            triggerHaptic('tap');
                            setPreference(pref.id);
                          }}
                          className={`flex flex-col items-start rounded-lg border px-4 py-3.5 text-left transition-colors ${
                            isSelected
                              ? 'border-[#3b82f6]/70 bg-[#3b82f6]/15'
                              : 'border-[#23232c] bg-[#121217] hover:border-[#60a5fa]/60'
                          }`}
                        >
                          <span
                            className={`text-sm font-semibold ${
                              isSelected ? 'text-[#93c5fd]' : 'text-[#f5f5f7]'
                            }`}
                          >
                            {pref.label}
                          </span>
                          <span className="mt-1 text-xs leading-relaxed text-[#a1a1aa]">
                            {pref.description}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Validation or API Error */}
              {(stepError || apiError) && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-[#ef4444]/35 bg-[#ef4444]/10 p-3 text-xs text-[#fca5a5]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{stepError || apiError}</span>
                </div>
              )}

              {/* Wizard Footer Navigation */}
              <div className="flex items-center justify-between gap-3 border-t border-[#23232c] pt-4">
                {step > 1 ? (
                  <button
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() => {
                      setStepError('');
                      setApiError('');
                      setStep((prev) => (prev - 1) as WizardStep);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#23232c] bg-[#121217] px-4 py-2.5 text-xs font-semibold text-[#f5f5f7] transition-colors hover:border-[#60a5fa] disabled:opacity-50"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Back</span>
                  </button>
                ) : (
                  <span className="text-xs text-[#a1a1aa]">
                    {photos.length > 0
                      ? `${photos.length} photo${photos.length > 1 ? 's' : ''} ready`
                      : '1 photo required'}
                  </span>
                )}

                {step < 3 ? (
                  <button
                    type="button"
                    onClick={handleNextStep}
                    disabled={step === 1 && photos.length === 0}
                    className="inline-flex items-center gap-2 rounded-md bg-white px-5 py-2.5 text-sm font-semibold text-[#09090b] transition-colors hover:bg-[#e4e4e7] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <span>Continue</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isAnalyzing || photos.length === 0}
                    onClick={() => void runAiFitScan(photos)}
                    className="inline-flex items-center gap-2 rounded-md bg-white px-6 py-2.5 text-sm font-bold text-[#09090b] transition-colors hover:bg-[#e4e4e7] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isAnalyzing ? (
                      <>
                        <RadialScanPulse size="sm" />
                        <span>{analysisStages[analysisStageIdx]}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        <span>Analyze My Fit</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
            )
          ) : !scanResult.photo_usable ? (
            /* Honest Abstention */
            <div className="rounded-lg border border-[#f59e0b]/30 bg-[#f59e0b]/10 p-6 text-center">
              <AlertCircle className="mx-auto h-8 w-8 text-[#fbbf24]" />
              <h3 className="mt-3 font-display text-2xl font-medium text-[#f5f5f7]">
                We couldn&apos;t read your proportions clearly
              </h3>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-[#fcd34d]">
                {scanResult.quality_feedback}
              </p>
              <button
                type="button"
                onClick={handleResetScan}
                className="mt-5 inline-flex items-center gap-2 rounded-md bg-white px-5 py-2.5 text-xs font-semibold text-[#09090b] hover:bg-[#e4e4e7]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Try another photo</span>
              </button>
            </div>
          ) : (
            /* RESULTS VIEW — Minimalistic, Calm, Cut-Aware */
            <div className="space-y-5">
              {/* Compact Confidence Summary Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#23232c] bg-[#121217] px-4 py-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#60a5fa]" />
                  <div>
                    <span className="font-semibold text-[#f5f5f7]">
                      {scanResult.detected_build || 'Body profile locked'}
                    </span>
                    <span className="mx-1.5 text-[#52525b]">·</span>
                    <span className="capitalize text-[#60a5fa]">
                      {scanResult.confidence_level} confidence
                    </span>
                    <span className="ml-1.5 text-[#8f94a3]">
                      (±{scanResult.uncertainty_cm.toFixed(1)} cm)
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleResetScan}
                  className="inline-flex shrink-0 items-center gap-1.5 font-medium text-[#a1a1aa] transition-colors hover:text-[#f5f5f7]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>New scan</span>
                </button>
              </div>

              {apiError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-[#ef4444]/35 bg-[#ef4444]/10 p-3 text-xs text-[#fca5a5]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{apiError}</span>
                </div>
              )}

              {/* 1. Prominent Boxed Measurements Card (with Inline Edit) */}
              <div className="rounded-xl border border-[#2a2a36] bg-[#121217] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#60a5fa]">
                      Your Measurements{hasManualEdits ? ' · Edited' : ''}
                    </p>
                    <p className="mt-0.5 text-xs text-[#8f94a3]">
                      Height <strong className="font-mono text-[#e4e4e7] tabular-nums">{scanResult.estimated_height_cm} cm</strong>
                      {' · '}Shoulder <strong className="font-mono text-[#e4e4e7] tabular-nums">{scanResult.shoulder_width_cm} cm</strong>
                      {' · '}Ideal flat top <strong className="font-mono text-[#60a5fa] tabular-nums">{scanResult.recommended_flat_width_cm} cm</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {hasManualEdits && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditChest(String(scanResult.chest_cm));
                          setEditWaist(String(scanResult.waist_cm));
                          setEditHips(String(scanResult.hips_cm));
                          setEditInseam(String(scanResult.inseam_cm));
                        }}
                        className="text-xs font-medium text-[#a1a1aa] underline underline-offset-2 hover:text-white"
                      >
                        Reset
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowMeasurementsEditor((prev) => !prev)}
                      className="inline-flex items-center gap-1 rounded-md border border-[#2a2a36] bg-[#0e0e13] px-3 py-1.5 text-xs font-semibold text-[#60a5fa] transition-colors hover:border-[#60a5fa] hover:text-white"
                    >
                      <span>{showMeasurementsEditor ? 'Done' : 'Edit'}</span>
                    </button>
                  </div>
                </div>

                {!showMeasurementsEditor ? (
                  <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {(
                      [
                        {
                          label: resolvedDepartment === 'Men' ? 'Chest' : 'Bust / Chest',
                          value: editChest || String(scanResult.chest_cm),
                        },
                        {
                          label: 'Waist',
                          value: editWaist || String(scanResult.waist_cm),
                        },
                        {
                          label: 'Hips',
                          value: editHips || String(scanResult.hips_cm),
                        },
                        {
                          label: 'Inseam',
                          value: editInseam || String(scanResult.inseam_cm),
                        },
                      ] as const
                    ).map((metric) => (
                      <div
                        key={metric.label}
                        className="rounded-lg border border-[#2a2a36] bg-[#0b0b0f] px-3.5 py-3"
                      >
                        <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#8f94a3]">
                          {metric.label}
                        </p>
                        <p className="mt-1 font-mono text-xl font-bold tracking-tight text-white tabular-nums">
                          {metric.value}
                          <span className="ml-1 text-xs font-medium text-[#8f94a3]">cm</span>
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-4 space-y-3">
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <label className="flex flex-col gap-1.5 rounded-lg border border-[#2a2a36] bg-[#0b0b0f] p-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8f94a3]">
                        <span>{resolvedDepartment === 'Men' ? 'Chest (cm)' : 'Bust (cm)'}</span>
                        <input
                          type="number"
                          step={0.5}
                          value={editChest}
                          onChange={(e) => setEditChest(e.target.value)}
                          className="h-10 rounded-md border border-[#23232c] bg-[#121217] px-2.5 font-mono text-base font-bold text-white tabular-nums focus:border-[#60a5fa] focus:outline-none"
                        />
                      </label>
                      <label className="flex flex-col gap-1.5 rounded-lg border border-[#2a2a36] bg-[#0b0b0f] p-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8f94a3]">
                        <span>Waist (cm)</span>
                        <input
                          type="number"
                          step={0.5}
                          value={editWaist}
                          onChange={(e) => setEditWaist(e.target.value)}
                          className="h-10 rounded-md border border-[#23232c] bg-[#121217] px-2.5 font-mono text-base font-bold text-white tabular-nums focus:border-[#60a5fa] focus:outline-none"
                        />
                      </label>
                      <label className="flex flex-col gap-1.5 rounded-lg border border-[#2a2a36] bg-[#0b0b0f] p-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8f94a3]">
                        <span>Hips (cm)</span>
                        <input
                          type="number"
                          step={0.5}
                          value={editHips}
                          onChange={(e) => setEditHips(e.target.value)}
                          className="h-10 rounded-md border border-[#23232c] bg-[#121217] px-2.5 font-mono text-base font-bold text-white tabular-nums focus:border-[#60a5fa] focus:outline-none"
                        />
                      </label>
                      <label className="flex flex-col gap-1.5 rounded-lg border border-[#2a2a36] bg-[#0b0b0f] p-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8f94a3]">
                        <span>Inseam (cm)</span>
                        <input
                          type="number"
                          step={0.5}
                          value={editInseam}
                          onChange={(e) => setEditInseam(e.target.value)}
                          className="h-10 rounded-md border border-[#23232c] bg-[#121217] px-2.5 font-mono text-base font-bold text-white tabular-nums focus:border-[#60a5fa] focus:outline-none"
                        />
                      </label>
                    </div>

                    {photos.length < 3 && (
                      <div>
                        <input
                          ref={extraPhotoInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="sr-only"
                          onChange={(e) => {
                            void handleAddPhotoFile(e.target.files?.[0] ?? null, true);
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          disabled={isAnalyzing}
                          onClick={() => extraPhotoInputRef.current?.click()}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-[#23232c] bg-[#0e0e13] px-3.5 py-2 text-xs font-semibold text-[#f5f5f7] transition-colors hover:border-[#60a5fa] disabled:opacity-50"
                        >
                          {isAnalyzing ? (
                            <>
                              <RadialScanPulse size="sm" />
                              <span>Refining with side photo…</span>
                            </>
                          ) : (
                            <>
                              <Plus className="h-3.5 w-3.5 text-[#60a5fa]" />
                              <span>
                                Add {photos.length === 1 ? 'side photo' : '3rd photo'} for tighter accuracy
                              </span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 2. Unified Minimal Accordion: Styles, Outfit Elevation & Brand Sizes */}
              <div className="divide-y divide-[#23232c] overflow-hidden rounded-2xl border border-[#2a2a36] bg-[#121217] text-[#f5f5f7]">
                {/* Dropdown 1: Styles That Suit You */}
                {resolvedStyleAdvice && liveCandidateProfile && (() => {
                  const styleGroups = (
                    resolvedDepartment === 'Men'
                      ? (['Tops', 'Bottoms', 'Jackets'] as const)
                      : (['Tops', 'Bottoms', 'Jackets', 'Dresses'] as const)
                  ).map((group) => getCategoryStyleGuidance(group, liveCandidateProfile));
                  const isOpen = openResultPanel === 'styles';
                  return (
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap');
                          setOpenResultPanel((prev) => (prev === 'styles' ? null : 'styles'));
                        }}
                        aria-expanded={isOpen}
                        className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left transition-colors hover:bg-[#171720] sm:px-5"
                      >
                        <div className="flex min-w-0 items-center gap-3.5">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[#3b82f6]/25 bg-[#3b82f6]/10 text-[#60a5fa]">
                            <Shirt className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <h3 className="truncate font-display text-[15px] font-semibold tracking-[-0.01em] text-white">
                              Styles that suit you
                            </h3>
                            <p className="mt-0.5 truncate text-xs text-[#9ca3af]">
                              Flattering cuts picked for your frame
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="hidden text-[11px] font-medium text-[#60a5fa] sm:inline">
                            {styleGroups.length} categories
                          </span>
                          <ChevronDown
                            className={`h-4 w-4 text-[#9ca3af] transition-transform duration-200 ${
                              isOpen ? 'rotate-180 text-white' : ''
                            }`}
                          />
                        </div>
                      </button>

                      {isOpen && (
                        <div className="border-t border-[#23232c] bg-[#0d0d12] p-4 sm:p-5">
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            {styleGroups.map((guide) => (
                              <div
                                key={guide.group}
                                className="rounded-xl border border-[#23232c] bg-[#121217] p-3.5"
                              >
                                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#60a5fa]">
                                  {guide.group}
                                </p>
                                <p className="mt-1 text-sm font-semibold text-white">
                                  {guide.recommendedTypes.join(' · ')}
                                </p>
                                <p className="mt-1 text-xs leading-relaxed text-[#a1a1aa]">
                                  {guide.group === 'Tops'
                                    ? resolvedStyleAdvice.top_advice
                                    : guide.group === 'Bottoms'
                                      ? resolvedStyleAdvice.bottom_advice
                                      : guide.summary}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Dropdown 2: Elevate Your Style */}
                {liveCandidateProfile && (() => {
                  const isOpen = openResultPanel === 'elevate';
                  return (
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap');
                          setOpenResultPanel((prev) => (prev === 'elevate' ? null : 'elevate'));
                        }}
                        aria-expanded={isOpen}
                        className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left transition-colors hover:bg-[#171720] sm:px-5"
                      >
                        <div className="flex min-w-0 items-center gap-3.5">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[#3b82f6]/25 bg-[#3b82f6]/10 text-[#60a5fa]">
                            <Sparkles className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <h3 className="truncate font-display text-[15px] font-semibold tracking-[-0.01em] text-white">
                              Elevate your style
                            </h3>
                            <p className="mt-0.5 truncate text-xs text-[#9ca3af]">
                              Outfit combos &amp; best colors for you
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="hidden text-[11px] font-medium text-[#60a5fa] sm:inline">
                            Stylist
                          </span>
                          <ChevronDown
                            className={`h-4 w-4 text-[#9ca3af] transition-transform duration-200 ${
                              isOpen ? 'rotate-180 text-white' : ''
                            }`}
                          />
                        </div>
                      </button>

                      {isOpen && (
                        <div className="border-t border-[#23232c] bg-[#0d0d12]">
                          <StyleElevationCard
                            profile={liveCandidateProfile}
                            compact
                            embedded
                            onShopPiece={
                              onShopCatalogPiece
                                ? (query) => {
                                    handleConfirmSave('session_only');
                                    onShopCatalogPiece(query);
                                  }
                                : undefined
                            }
                          />
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Dropdown 3: Your Size Across Brands */}
                {(() => {
                  const isOpen = openResultPanel === 'brands';
                  return (
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap');
                          setOpenResultPanel((prev) => (prev === 'brands' ? null : 'brands'));
                        }}
                        aria-expanded={isOpen}
                        className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left transition-colors hover:bg-[#171720] sm:px-5"
                      >
                        <div className="flex min-w-0 items-center gap-3.5">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[#3b82f6]/25 bg-[#3b82f6]/10 text-[#60a5fa]">
                            <Ruler className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <h3 className="truncate font-display text-[15px] font-semibold tracking-[-0.01em] text-white">
                              Your size across brands
                            </h3>
                            <p className="mt-0.5 truncate text-xs text-[#9ca3af]">
                              Recommended sizes by cut &amp; store
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="hidden text-[11px] font-medium text-[#60a5fa] tabular-nums sm:inline">
                            {brandPassport.length} brands
                          </span>
                          <ChevronDown
                            className={`h-4 w-4 text-[#9ca3af] transition-transform duration-200 ${
                              isOpen ? 'rotate-180 text-white' : ''
                            }`}
                          />
                        </div>
                      </button>

                      {isOpen && (
                        <div className="border-t border-[#23232c] bg-[#0d0d12] p-4 sm:p-5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="inline-flex rounded-md border border-[#23232c] bg-[#121217] p-0.5 text-[11px]">
                              {(
                                [
                                  { id: 'Tops' as const, label: 'Tops' },
                                  { id: 'Trousers' as const, label: 'Bottoms' },
                                ] as const
                              ).map((cat) => (
                                <button
                                  key={cat.id}
                                  type="button"
                                  onClick={() => setPassportCategory(cat.id)}
                                  className={`rounded px-2.5 py-1 font-semibold transition-colors ${
                                    passportCategory === cat.id
                                      ? 'bg-white text-[#09090b]'
                                      : 'text-[#9ea2ae] hover:text-[#f5f5f7]'
                                  }`}
                                >
                                  {cat.label}
                                </button>
                              ))}
                            </div>

                            <div className="inline-flex rounded-md border border-[#23232c] bg-[#121217] p-0.5 text-[11px]">
                              {(['Men', 'Women', 'Unisex'] as const).map((dept) => (
                                <button
                                  key={dept}
                                  type="button"
                                  onClick={() => setResolvedDepartment(dept)}
                                  className={`rounded px-2 py-1 font-semibold transition-colors ${
                                    resolvedDepartment === dept
                                      ? 'bg-white text-[#09090b]'
                                      : 'text-[#9ea2ae] hover:text-[#f5f5f7]'
                                  }`}
                                >
                                  {dept}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Garment Cut Switcher */}
                          <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                            <div className="grid grid-cols-3 rounded-lg border border-[#23232c] bg-[#121217] p-1 text-xs">
                              {(
                                [
                                  { id: 'slim' as const, label: 'Slim' },
                                  { id: 'regular' as const, label: 'Regular' },
                                  { id: 'oversized' as const, label: 'Oversized' },
                                ] as const
                              ).map((cutOpt) => (
                                <button
                                  key={cutOpt.id}
                                  type="button"
                                  onClick={() => {
                                    triggerHaptic('tap');
                                    setPassportCut(cutOpt.id);
                                  }}
                                  className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                                    passportCut === cutOpt.id
                                      ? 'bg-[#3b82f6]/20 text-[#93c5fd]'
                                      : 'text-[#9ea2ae] hover:text-[#f5f5f7]'
                                  }`}
                                >
                                  {cutOpt.label}
                                </button>
                              ))}
                            </div>

                            <div className="relative sm:w-52">
                              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717a]" />
                              <input
                                type="text"
                                value={brandSearch}
                                onChange={(e) => setBrandSearch(e.target.value)}
                                placeholder="Search brand…"
                                aria-label="Filter brands"
                                className="h-9 w-full rounded-lg border border-[#23232c] bg-[#121217] pl-8 pr-3 text-xs text-[#f5f5f7] placeholder:text-[#71717a] focus:border-[#60a5fa] focus:outline-none"
                              />
                            </div>
                          </div>

                          <div className="mt-3 divide-y divide-[#23232c] overflow-hidden rounded-xl border border-[#23232c] bg-[#121217]">
                            {visibleBrandPassport.length > 0 ? (
                              visibleBrandPassport.map((entry) => (
                                <div
                                  key={entry.brandName}
                                  className="flex items-center justify-between gap-4 px-4 py-3"
                                >
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-[#f5f5f7]">{entry.brandName}</p>
                                    <p className="mt-0.5 text-xs text-[#8f94a3]">{entry.note}</p>
                                  </div>

                                  {entry.status === 'matched' && entry.primarySize ? (
                                    <div className="shrink-0 text-right">
                                      <span className="font-mono text-base font-bold text-[#60a5fa] tabular-nums">
                                        {entry.primarySize}
                                      </span>
                                      {entry.secondarySize && (
                                        <span className="block font-mono text-[11px] text-[#8f94a3] tabular-nums">
                                          {entry.secondarySize}
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="shrink-0 font-mono text-xs text-[#6e7380]">—</span>
                                  )}
                                </div>
                              ))
                            ) : (
                              <div className="px-4 py-6 text-center text-xs text-[#8f94a3]">
                                No brands match &ldquo;{brandSearch.trim()}&rdquo;.
                              </div>
                            )}
                          </div>

                          {!brandSearch.trim() && brandPassport.length > 6 && (
                            <button
                              type="button"
                              onClick={() => setShowAllBrands((prev) => !prev)}
                              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#23232c] bg-[#121217] py-2.5 text-xs font-semibold text-[#d4d4d8] transition-colors hover:border-[#60a5fa] hover:text-white"
                            >
                              <span>
                                {showAllBrands
                                  ? 'Show top 6 brands'
                                  : `View all ${brandPassport.length} brands`}
                              </span>
                              <ChevronDown
                                className={`h-3.5 w-3.5 transition-transform ${
                                  showAllBrands ? 'rotate-180' : ''
                                }`}
                              />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* 4. Clean Save Controls */}
              <div className="rounded-xl border border-[#23232c] bg-[#121217] p-5">
                <p className="text-xs font-semibold text-[#f5f5f7]">
                  Save this profile on your device?
                </p>

                {saveChoice === 'ask' ? (
                  <div className="mt-3 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (activeProfile) {
                            setProfileName(activeProfile.name || 'My Fit');
                            setSaveChoice('update_active');
                          } else {
                            setProfileName('My Fit');
                            setSaveChoice('save_new');
                          }
                        }}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white px-4 py-2.5 text-xs font-semibold text-[#09090b] transition-colors hover:bg-[#e4e4e7] sm:flex-none"
                      >
                        <BookmarkCheck className="h-3.5 w-3.5" />
                        <span>
                          {activeProfile
                            ? `Update "${activeProfile.name || 'My Fit'}"`
                            : 'Save My Fit Profile'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setProfileName('');
                          setSaveChoice('save_new');
                        }}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#23232c] bg-[#16161d] px-4 py-2.5 text-xs font-medium text-[#f5f5f7] transition-colors hover:border-[#60a5fa] sm:flex-none"
                      >
                        <UserPlus className="h-3.5 w-3.5 text-[#60a5fa]" />
                        <span>Save for friend / family</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleConfirmSave('session_only')}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-[#3b82f6]/40 bg-[#3b82f6]/10 px-4 py-3 text-left transition-colors hover:border-[#60a5fa] hover:bg-[#3b82f6]/15"
                    >
                      <div>
                        <span className="block text-sm font-semibold text-white">
                          Continue to catalog
                        </span>
                        <span className="block text-[11px] text-[#93c5fd]">
                          Use this scan once without saving to your device
                        </span>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-[#60a5fa]" />
                    </button>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap items-end gap-2.5">
                    <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-[11px] font-medium text-[#a1a1aa]">
                      <span>Profile name</span>
                      <input
                        type="text"
                        maxLength={40}
                        autoFocus
                        value={profileName}
                        onChange={(e) => setProfileName(e.target.value)}
                        placeholder={saveChoice === 'save_new' ? 'e.g. Sarah, Marcus' : 'My Fit'}
                        className="h-9 rounded-lg border border-[#23232c] bg-[#0e0e13] px-3 text-xs text-white placeholder:text-[#71717a] focus:border-[#60a5fa] focus:outline-none"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => handleConfirmSave(saveChoice)}
                      className="rounded-md bg-white px-4 py-2 text-xs font-semibold text-[#09090b] transition-colors hover:bg-[#e4e4e7]"
                    >
                      Save &amp; Continue
                    </button>
                    <button
                      type="button"
                      onClick={() => setSaveChoice('ask')}
                      className="rounded-full border border-[#23232c] px-3.5 py-2 text-xs text-[#a1a1aa] hover:border-[#60a5fa] hover:text-white"
                    >
                      Back
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
