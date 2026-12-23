import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  Camera,
  CheckCircle2,
  FlipHorizontal2,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  SwitchCamera,
  Timer,
  Upload,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import {
  BRAND_CALIBRATION_SPECS,
  type BrandAnchorCut,
  type BrandAnchorGarmentType,
  type FrameSomatotype,
} from '../lib/aptumAnthropometrics';
import { compareBodyProfileToChart } from '../lib/sizingEngine';
import type {
  Brand,
  FitFeedbackOutcome,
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
}

type CaptureTab = 'upload' | 'camera';
type CameraFacing = 'environment' | 'user';
type TimerOption = 0 | 3 | 5 | 10;
type ScanDepartmentChoice = 'Auto' | ShopperDepartment;
type WizardStep = 1 | 2 | 3 | 4;

const STEP_LABELS: Record<WizardStep, string> = {
  1: 'Photo',
  2: 'Height & Weight',
  3: 'Build & Fit',
  4: 'Optional Boost',
};

const KNOWN_BRAND_OPTIONS = Object.keys(BRAND_CALIBRATION_SPECS);
const KNOWN_SIZE_OPTIONS = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL'] as const;
const TROUSER_WAIST_OPTIONS = [
  24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 36, 38, 40, 42,
] as const;

function cmToFeetInches(cmValue: number): string {
  if (!Number.isFinite(cmValue) || cmValue <= 0) return '';
  const totalInches = Math.round(cmValue / 2.54);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  return `${feet}'${inches}"`;
}

async function compressImageToJpegBase64(
  source: File | Blob,
  maxDimension = 600
): Promise<{ dataUrl: string; base64: string; mimeType: 'image/jpeg' }> {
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
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        const base64 = dataUrl.split(',')[1] ?? '';
        URL.revokeObjectURL(objectUrl);
        resolve({ dataUrl, base64, mimeType: 'image/jpeg' });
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
}) => {
  const [step, setStep] = useState<WizardStep>(1);
  const [captureTab, setCaptureTab] = useState<CaptureTab>('upload');
  const [unitSystem, setUnitSystem] = useState<'metric' | 'imperial'>('metric');
  const [heightCm, setHeightCm] = useState<string>('170');
  const [heightFt, setHeightFt] = useState<string>('5');
  const [heightIn, setHeightIn] = useState<string>('7');
  const [weightKg, setWeightKg] = useState<string>('');
  const [weightLbs, setWeightLbs] = useState<string>('');
  const [departmentChoice, setDepartmentChoice] = useState<ScanDepartmentChoice>(
    activeProfile?.department ?? 'Auto'
  );
  const [userBuild, setUserBuild] = useState<'auto' | FrameSomatotype>('auto');
  const [resolvedDepartment, setResolvedDepartment] = useState<ShopperDepartment>('Unisex');
  const [passportCategory, setPassportCategory] = useState<'Tops' | 'Trousers'>('Tops');
  const [preference, setPreference] = useState<FitPreference>(
    activeProfile?.preference ?? 'regular'
  );

  // Step 4 optional anchors
  const [trouserWaist, setTrouserWaist] = useState<string>('');
  const [knownBrand, setKnownBrand] = useState<string>('');
  const [knownSize, setKnownSize] = useState<string>('');
  const [knownGarmentType, setKnownGarmentType] = useState<BrandAnchorGarmentType>('top');
  const [knownGarmentCut, setKnownGarmentCut] = useState<BrandAnchorCut>('regular');
  const [knownFitFeel, setKnownFitFeel] = useState<FitFeedbackOutcome>('perfect');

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

  const filteredBrandOptions = useMemo(() => {
    if (departmentChoice === 'Men') {
      return KNOWN_BRAND_OPTIONS.filter((b) => b.includes('(Men)') || b.includes('(Unisex)'));
    }
    if (departmentChoice === 'Women') {
      return KNOWN_BRAND_OPTIONS.filter((b) => b.includes('(Women)') || b.includes('(Unisex)'));
    }
    return KNOWN_BRAND_OPTIONS;
  }, [departmentChoice]);

  const validBrandSizeOptions = useMemo(() => {
    if (!knownBrand || !BRAND_CALIBRATION_SPECS[knownBrand]) {
      return [...KNOWN_SIZE_OPTIONS];
    }
    return Object.keys(BRAND_CALIBRATION_SPECS[knownBrand]);
  }, [knownBrand]);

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
    const maxDim = 600;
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
    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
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
      const compressed = await compressImageToJpegBase64(file, 600);
      const nextPhoto: ScanPhotoItem = {
        id: `file_${Date.now().toString(36)}`,
        angle: nextAngleForIndex(photos.length),
        dataUrl: compressed.dataUrl,
        base64: compressed.base64,
        mimeType: compressed.mimeType,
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

  const getParsedHeightAndWeight = () => {
    const parsedHeight =
      unitSystem === 'imperial'
        ? Math.round(
            (Number.parseFloat(heightFt || '0') * 12 + Number.parseFloat(heightIn || '0')) *
              2.54 *
              10
          ) / 10
        : Number.parseFloat(heightCm);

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
      setStep(2);
      return;
    }
    if (step === 2) {
      const { parsedHeight, parsedWeight } = getParsedHeightAndWeight();
      if (!Number.isFinite(parsedHeight) || parsedHeight < 120 || parsedHeight > 230) {
        setStepError(
          unitSystem === 'imperial'
            ? 'Please enter a height between 4 ft 0 in and 7 ft 6 in.'
            : 'Please enter a height between 120 cm and 230 cm.'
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
      setStep(3);
      return;
    }
    if (step === 3) {
      setStep(4);
    }
  };

  const scanCacheRef = useRef<Map<string, AiFitScanResult>>(new Map());
  const lastScanAttemptRef = useRef<number>(0);

  const runAiFitScan = async (photoList: ScanPhotoItem[]) => {
    setApiError('');
    setStepError('');
    const { parsedHeight, parsedWeight } = getParsedHeightAndWeight();

    if (!Number.isFinite(parsedHeight) || parsedHeight < 120 || parsedHeight > 230) {
      setApiError('Enter a valid height so APTUM can scale your photo accurately.');
      return;
    }
    if (photoList.length === 0) {
      setApiError('Upload or capture at least one photo first.');
      return;
    }

    const now = Date.now();
    if (isAnalyzing || now - lastScanAttemptRef.current < 1200) {
      return;
    }
    lastScanAttemptRef.current = now;

    const parsedTrouserWaist = trouserWaist ? Number.parseFloat(trouserWaist) : null;

    const cacheKey = JSON.stringify({
      height: parsedHeight,
      weight: parsedWeight,
      trouserWaist: parsedTrouserWaist,
      dept: departmentChoice,
      build: userBuild,
      pref: preference,
      knownBrand,
      knownSize,
      knownGarmentType,
      knownGarmentCut,
      knownFitFeel,
      photos: photoList.map((p) => `${p.angle}:${p.base64.slice(0, 120)}:${p.base64.length}`).join('|'),
    });

    if (scanCacheRef.current.has(cacheKey)) {
      const cached = scanCacheRef.current.get(cacheKey)!;
      setScanResult(cached);
      setResolvedDepartment(
        departmentChoice === 'Auto' ? cached.detected_department : departmentChoice
      );
      setEditChest(String(cached.chest_cm));
      setEditWaist(String(cached.waist_cm));
      setEditHips(String(cached.hips_cm));
      setEditInseam(String(cached.inseam_cm));
      setSaveChoice('ask');
      return;
    }

    setIsAnalyzing(true);
    try {
      const response = await fetch('/api/ai-fit-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: photoList.map((p) => ({
            imageBase64: p.base64,
            mimeType: p.mimeType,
            angle: p.angle,
          })),
          heightCm: parsedHeight,
          weightKg: parsedWeight,
          trouserWaistInches: parsedTrouserWaist,
          department: departmentChoice,
          userBuild: userBuild === 'auto' ? undefined : userBuild,
          preference,
          knownBrandRef:
            knownBrand && knownSize
              ? {
                  brand: knownBrand,
                  size: knownSize,
                  garmentType: knownGarmentType,
                  garmentCut: knownGarmentCut,
                  fitFeel: knownFitFeel,
                }
              : undefined,
          fitFeedbackHistory: activeProfile?.fit_feedback?.slice(0, 6),
        }),
      });

      const payload = (await response.json()) as {
        ok?: boolean;
        scan?: AiFitScanResult;
        error?: string;
      };

      if (!response.ok || !payload.ok || !payload.scan) {
        throw new Error(payload.error || 'APTUM AI could not analyze this photo right now.');
      }

      scanCacheRef.current.set(cacheKey, payload.scan);
      setScanResult(payload.scan);
      setResolvedDepartment(
        departmentChoice === 'Auto' ? payload.scan.detected_department : departmentChoice
      );
      setEditChest(String(payload.scan.chest_cm));
      setEditWaist(String(payload.scan.waist_cm));
      setEditHips(String(payload.scan.hips_cm));
      setEditInseam(String(payload.scan.inseam_cm));
      setSaveChoice('ask');
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : 'Unable to reach APTUM AI right now. Please try again.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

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
      preference,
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

    return brands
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
        return {
          brandName: brand.name,
          status: outcome.status,
          recommendedSize: outcome.recommended_size,
          note:
            outcome.status === 'matched'
              ? outcome.between_sizes_note
                ? 'Between sizes'
                : `${chosen.gender_context ?? resolvedDepartment} · ${passportCategory === 'Tops' ? 'Tops' : 'Bottoms'}`
              : 'Outside chart range',
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [brands, charts, measurements, liveCandidateProfile, resolvedDepartment, passportCategory]);

  const handleResetScan = () => {
    stopCamera();
    setScanResult(null);
    setPhotos([]);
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
    onSaveProfile(finalProfile, mode);
    onClose();
  };

  if (!open) return null;

  const parsedHeightNum = Number.parseFloat(heightCm);
  const imperialHeight = cmToFeetInches(parsedHeightNum);
  const primaryPhoto = photos[0] ?? null;

  const buildOptions = [
    { id: 'auto' as const, label: 'Auto', hint: 'Let AI estimate' },
    { id: 'lean_slim' as const, label: 'Slim', hint: 'Narrow & lean frame' },
    { id: 'athletic_taper' as const, label: 'Athletic', hint: 'Broader chest, trim waist' },
    { id: 'balanced_average' as const, label: 'Regular', hint: 'Balanced proportions' },
    {
      id: departmentChoice === 'Women' ? ('curvy_full' as const) : ('broad_muscular' as const),
      label: departmentChoice === 'Women' ? 'Curvy' : 'Broad',
      hint: departmentChoice === 'Women' ? 'Fuller bust & hips' : 'Wider shoulders & torso',
    },
  ];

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
          scanResult ? 'max-w-4xl' : 'max-w-xl'
        }`}
      >
        {/* Clean Compact Header with Step Indicator */}
        <div className="border-b border-[#23232c] bg-[#0e0e13] px-6 py-4 text-white">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#60a5fa]">
                {scanResult ? 'Scan Complete' : `Step ${step} of 4 · ${STEP_LABELS[step]}`}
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
                      : step === 3
                        ? 'Build & fit preference'
                        : 'Optional accuracy boost'}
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
            <div className="mt-3 grid grid-cols-4 gap-1.5" aria-hidden="true">
              {([1, 2, 3, 4] as WizardStep[]).map((s) => (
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
        <div className="overflow-y-auto p-6">
          {!scanResult ? (
            <div className="space-y-5">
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
                        <button
                          type="button"
                          onClick={() => void startCamera('environment')}
                          className="mt-4 rounded-md bg-white px-4 py-2 text-xs font-semibold text-[#09090b] hover:bg-[#e4e4e7]"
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
                        <span className="mt-4 rounded-md border border-[#23232c] bg-[#0e0e13] px-4 py-2 text-xs font-semibold text-[#f5f5f7]">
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
                          Height sets the photo scale. Weight helps lock accuracy within ±2 cm.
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

                    {unitSystem === 'metric' ? (
                      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#f5f5f7]">
                          <span>
                            Height (cm) <span className="text-[#60a5fa]">*</span>
                          </span>
                          <div className="relative">
                            <input
                              type="number"
                              min={120}
                              max={230}
                              step={1}
                              value={heightCm}
                              onChange={(e) => setHeightCm(e.target.value)}
                              placeholder="170"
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
                            Weight (kg) <span className="font-normal text-[#a1a1aa]">· recommended</span>
                          </span>
                          <input
                            type="number"
                            min={30}
                            max={220}
                            step={0.5}
                            value={weightKg}
                            onChange={(e) => setWeightKg(e.target.value)}
                            placeholder="e.g. 62"
                            className="h-12 w-full rounded-lg border border-[#23232c] bg-[#121217] px-3.5 font-mono text-base font-medium tabular-nums focus:border-[#3b82f6]/60 focus:outline-none"
                          />
                        </label>
                      </div>
                    ) : (
                      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5 text-xs font-semibold text-[#f5f5f7]">
                          <span>
                            Height (ft / in) <span className="text-[#60a5fa]">*</span>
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
                                onChange={(e) => setHeightFt(e.target.value)}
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
                                onChange={(e) => setHeightIn(e.target.value)}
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
                            Weight (lbs) <span className="font-normal text-[#a1a1aa]">· recommended</span>
                          </span>
                          <input
                            type="number"
                            min={66}
                            max={485}
                            step={1}
                            value={weightLbs}
                            onChange={(e) => setWeightLbs(e.target.value)}
                            placeholder="e.g. 136"
                            className="h-12 w-full rounded-lg border border-[#23232c] bg-[#121217] px-3.5 font-mono text-base font-medium tabular-nums focus:border-[#3b82f6]/60 focus:outline-none"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 3: BODY BUILD & FIT PREFERENCE */}
              {step === 3 && (
                <div className="space-y-6">
                  <div>
                    <p className="text-xs font-semibold text-[#f5f5f7]">1. Your body build</p>
                    <p className="mt-0.5 text-xs text-[#a1a1aa]">
                      Helps estimate torso depth accurately from a single photo.
                    </p>
                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {buildOptions.map((opt) => {
                        const isSelected =
                          userBuild === opt.id ||
                          (opt.id === 'broad_muscular' && userBuild === 'curvy_full') ||
                          (opt.id === 'curvy_full' && userBuild === 'broad_muscular');
                        return (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => setUserBuild(opt.id)}
                            className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors ${
                              isSelected
                                ? 'border-white bg-white text-[#09090b]'
                                : 'border-[#23232c] bg-[#121217] text-[#f5f5f7] hover:border-[#60a5fa]'
                            }`}
                          >
                            <span className="text-sm font-semibold">{opt.label}</span>
                            <span
                              className={`text-xs ${
                                isSelected ? 'text-[#c9ccd6]' : 'text-[#a1a1aa]'
                              }`}
                            >
                              {opt.hint}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="border-t border-[#23232c] pt-5">
                    <p className="text-xs font-semibold text-[#f5f5f7]">
                      2. How do you prefer clothes to fit?
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(
                        [
                          { id: 'fitted', label: 'Fitted' },
                          { id: 'regular', label: 'Regular' },
                          { id: 'relaxed', label: 'Relaxed' },
                          { id: 'oversized', label: 'Oversized' },
                        ] as const
                      ).map((pref) => (
                        <button
                          key={pref.id}
                          type="button"
                          onClick={() => setPreference(pref.id)}
                          className={`rounded-lg border py-3 text-sm font-semibold transition-colors ${
                            preference === pref.id
                              ? 'border-[#3b82f6]/60 bg-[#3b82f6]/15 text-[#60a5fa]'
                              : 'border-[#23232c] bg-[#121217] text-[#f5f5f7] hover:border-[#60a5fa]'
                          }`}
                        >
                          {pref.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 4: OPTIONAL ACCURACY BOOSTERS */}
              {step === 4 && (
                <div className="space-y-4">
                  <p className="text-xs leading-relaxed text-[#a1a1aa]">
                    Both fields below are completely optional. Filling even one locks waist and chest measurements closer to a tape measure—or click <strong className="text-[#f5f5f7]">Analyze My Fit</strong> right away.
                  </p>

                  <div className="rounded-lg border border-[#23232c] bg-[#121217] p-4">
                    <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#f5f5f7]">
                      <span>Usual pants / jeans waist (optional)</span>
                      <select
                        aria-label="Usual pants or jeans waist in inches"
                        value={trouserWaist}
                        onChange={(e) => setTrouserWaist(e.target.value)}
                        className="h-11 rounded-md border border-[#23232c] bg-[#0e0e13]/50 px-3 font-mono text-sm font-medium text-[#f5f5f7] focus:border-[#3b82f6]/60 focus:bg-[#121217] focus:outline-none"
                      >
                        <option value="">Skip</option>
                        {TROUSER_WAIST_OPTIONS.map((w) => (
                          <option key={w} value={String(w)}>
                            W{w}&quot; (~{Math.round(w * 2.54 + (departmentChoice === 'Women' ? 0.5 : 1.4))} cm)
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="space-y-3 rounded-lg border border-[#23232c] bg-[#121217] p-4">
                    <p className="text-xs font-semibold text-[#f5f5f7]">
                      1 brand &amp; size you already wear (optional)
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      <select
                        aria-label="Known brand reference"
                        value={knownBrand}
                        onChange={(e) => {
                          const nextBrand = e.target.value;
                          setKnownBrand(nextBrand);
                          const nextSizes =
                            nextBrand && BRAND_CALIBRATION_SPECS[nextBrand]
                              ? Object.keys(BRAND_CALIBRATION_SPECS[nextBrand])
                              : [];
                          if (!nextSizes.includes(knownSize)) {
                            setKnownSize('');
                          }
                        }}
                        className="col-span-2 h-11 rounded-md border border-[#23232c] bg-[#0e0e13]/50 px-3 text-sm text-[#f5f5f7] focus:border-[#3b82f6]/60 focus:bg-[#121217] focus:outline-none"
                      >
                        <option value="">Skip</option>
                        {filteredBrandOptions.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Known brand size"
                        value={knownSize}
                        onChange={(e) => setKnownSize(e.target.value)}
                        disabled={!knownBrand}
                        className="h-11 rounded-md border border-[#23232c] bg-[#0e0e13]/50 px-3 font-mono text-sm text-[#f5f5f7] focus:border-[#3b82f6]/60 focus:bg-[#121217] focus:outline-none disabled:opacity-45"
                      >
                        <option value="">Size</option>
                        {validBrandSizeOptions.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>

                    {knownBrand && knownSize && (
                      <div className="space-y-3 border-t border-[#23232c] pt-3">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                          {(
                            [
                              { id: 'top' as const, label: 'Top / Tee' },
                              { id: 'bottom' as const, label: 'Pants / Shorts' },
                              ...(departmentChoice === 'Men'
                                ? []
                                : [{ id: 'dress' as const, label: 'Dress' }]),
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setKnownGarmentType(opt.id)}
                              className={`rounded-md border py-2 text-xs font-semibold transition-colors ${
                                knownGarmentType === opt.id
                                  ? 'border-white bg-white text-[#09090b]'
                                  : 'border-[#23232c] bg-[#121217] text-[#a1a1aa] hover:border-[#60a5fa]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              { id: 'slim' as const, label: 'Slim cut' },
                              { id: 'regular' as const, label: 'Regular cut' },
                              { id: 'relaxed_oversized' as const, label: 'Relaxed cut' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setKnownGarmentCut(opt.id)}
                              className={`rounded-md border py-2 text-xs font-semibold transition-colors ${
                                knownGarmentCut === opt.id
                                  ? 'border-white bg-white text-[#09090b]'
                                  : 'border-[#23232c] bg-[#121217] text-[#a1a1aa] hover:border-[#60a5fa]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              { id: 'too_tight' as const, label: 'Feels tight' },
                              { id: 'perfect' as const, label: 'Fits great' },
                              { id: 'too_loose' as const, label: 'Feels loose' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setKnownFitFeel(opt.id)}
                              className={`rounded-md border py-2 text-xs font-semibold transition-colors ${
                                knownFitFeel === opt.id
                                  ? 'border-[#3b82f6]/60 bg-[#3b82f6]/15 text-[#60a5fa]'
                                  : 'border-[#23232c] bg-[#121217] text-[#a1a1aa] hover:border-[#60a5fa]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <p className="flex items-center gap-2 text-xs text-[#a1a1aa]">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-[#60a5fa]" />
                    <span>Your photo is analyzed once in memory and never stored.</span>
                  </p>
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

                {step < 4 ? (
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
                        <Loader2 className="h-4 w-4 animate-spin text-[#60a5fa]" />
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
            /* RESULTS VIEW */
            <div className="space-y-5">
              {/* Calm Confidence Banner */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#3b82f6]/35 bg-[#3b82f6]/15 px-4 py-3 text-xs">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#60a5fa]" />
                  <div>
                    <span className="font-bold text-[#f5f5f7]">
                      {scanResult.photos_analyzed} photo{scanResult.photos_analyzed > 1 ? 's' : ''} analyzed ·{' '}
                      <span className="capitalize text-[#60a5fa]">{scanResult.confidence_level} confidence</span>{' '}
                      (±{scanResult.uncertainty_cm.toFixed(1)} cm)
                    </span>
                    <p className="mt-0.5 text-[#a1a1aa]">{scanResult.calibration_notes}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleResetScan}
                  className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#60a5fa] underline underline-offset-4 hover:text-[#f5f5f7]"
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

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Left: Editable Measurements + Tape Guide + Optional Side Photo Refine */}
                <div className="space-y-4 rounded-lg border border-[#23232c] bg-[#121217] p-5 lg:col-span-5">
                  {scanResult.estimated_height_cm > 0 && (
                    <div className="flex items-center justify-between gap-2 rounded-md border border-[#3b82f6]/35 bg-[#3b82f6]/10 px-3 py-2 text-xs">
                      <div>
                        <span className="font-semibold text-white">AI Estimated Height: </span>
                        <span className="font-mono text-[#60a5fa]">{scanResult.estimated_height_cm} cm</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setHeightCm(String(scanResult.estimated_height_cm));
                          setApiError('Applied AI estimated height successfully.');
                        }}
                        className="rounded bg-[#3b82f6]/20 px-2.5 py-1 text-[11px] font-semibold text-[#60a5fa] hover:bg-[#3b82f6]/30"
                      >
                        Use height
                      </button>
                    </div>
                  )}

                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-bold text-[#f5f5f7]">
                      Estimated Measurements
                    </h3>
                    <span className="text-[11px] font-medium text-[#a1a1aa]">Editable</span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
                      <span>{resolvedDepartment === 'Men' ? 'Chest (cm)' : 'Bust / Chest (cm)'}</span>
                      <input
                        type="number"
                        step={0.5}
                        value={editChest}
                        onChange={(e) => setEditChest(e.target.value)}
                        className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 font-mono text-sm font-medium text-white tabular-nums focus:border-[#60a5fa] focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
                      <span>Waist (cm)</span>
                      <input
                        type="number"
                        step={0.5}
                        value={editWaist}
                        onChange={(e) => setEditWaist(e.target.value)}
                        className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 font-mono text-sm font-medium text-white tabular-nums focus:border-[#60a5fa] focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
                      <span>Hips (cm)</span>
                      <input
                        type="number"
                        step={0.5}
                        value={editHips}
                        onChange={(e) => setEditHips(e.target.value)}
                        className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 font-mono text-sm font-medium text-white tabular-nums focus:border-[#60a5fa] focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
                      <span>Inseam (cm)</span>
                      <input
                        type="number"
                        step={0.5}
                        value={editInseam}
                        onChange={(e) => setEditInseam(e.target.value)}
                        className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 font-mono text-sm font-medium text-white tabular-nums focus:border-[#60a5fa] focus:outline-none"
                      />
                    </label>
                  </div>

                  <p className="text-[11px] leading-relaxed text-[#a1a1aa]">
                    <strong className="text-[#f5f5f7]">Tape landmarks:</strong> Chest at fullest point · Waist above navel · Hips at fullest seat.
                  </p>

                  {hasManualEdits && (
                    <div className="flex items-center justify-between gap-2 rounded-md border border-[#3b82f6]/35 bg-[#3b82f6]/15 px-3 py-2 text-[11px] text-[#60a5fa]">
                      <span className="font-semibold">Sizes updated to your edits.</span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditChest(String(scanResult.chest_cm));
                          setEditWaist(String(scanResult.waist_cm));
                          setEditHips(String(scanResult.hips_cm));
                          setEditInseam(String(scanResult.inseam_cm));
                        }}
                        className="shrink-0 font-semibold underline underline-offset-2 hover:text-[#f5f5f7]"
                      >
                        Reset
                      </button>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-4 border-t border-[#23232c] pt-3 text-xs text-[#a1a1aa]">
                    <span>
                      Shoulder <strong className="font-mono text-[#f5f5f7] tabular-nums">{scanResult.shoulder_width_cm} cm</strong>
                    </span>
                    <span>
                      Ideal flat top <strong className="font-mono text-[#60a5fa] tabular-nums">{scanResult.recommended_flat_width_cm} cm</strong>
                    </span>
                  </div>

                  <div className="border-t border-[#23232c] pt-3 text-xs">
                    <p className="font-semibold text-[#f5f5f7]">
                      {scanResult.detected_build || 'Frame summary'}
                    </p>
                    <p className="mt-1 leading-relaxed text-[#a1a1aa]">{scanResult.frame_summary}</p>
                  </div>

                  {photos.length < 3 && (
                    <div className="border-t border-[#23232c] pt-3">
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
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Refining with side photo…</span>
                          </>
                        ) : (
                          <>
                            <Plus className="h-3.5 w-3.5 text-[#60a5fa]" />
                            <span>Add {photos.length === 1 ? 'side photo' : '3rd photo'} for tighter accuracy</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {/* Right: Brand Size Passport + Save Prompt */}
                <div className="flex flex-col justify-between rounded-lg border border-[#23232c] bg-[#121217] p-5 text-[#f5f5f7] lg:col-span-7">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-medium text-[#60a5fa]">Brand Size Passport</p>
                        <h3 className="mt-0.5 font-display text-xl font-medium text-[#f5f5f7]">
                          Your sizes across {brandPassport.length} brands
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <div className="inline-flex rounded border border-[#23232c] bg-[#0e0e13] p-0.5 text-[11px]">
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
                        <div className="inline-flex rounded border border-[#23232c] bg-[#0e0e13] p-0.5 text-[11px]">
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
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-2">
                      {brandPassport.map((entry) => (
                        <div
                          key={entry.brandName}
                          className="flex items-center justify-between gap-2 rounded-md border border-[#23232c] bg-[#0e0e13] px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-[#f5f5f7]">
                              {entry.brandName}
                            </p>
                            <p className="truncate text-[10px] text-[#8d92a0]">{entry.note}</p>
                          </div>
                          {entry.status === 'matched' && entry.recommendedSize ? (
                            <span className="shrink-0 font-mono text-sm font-bold text-[#60a5fa] tabular-nums">
                              {entry.recommendedSize}
                            </span>
                          ) : (
                            <span className="shrink-0 font-mono text-xs text-[#6e7380]">—</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Clean Save Controls */}
                  <div className="mt-5 border-t border-[#23232c] pt-4">
                    <p className="text-xs font-semibold text-[#f5f5f7]">
                      Save this profile on your device?
                    </p>

                    {saveChoice === 'ask' ? (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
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
                          className="inline-flex items-center gap-1.5 rounded-md bg-white px-4 py-2 text-xs font-semibold text-[#09090b] transition-colors hover:bg-[#e4e4e7]"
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
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#23232c] bg-[#16161d] px-3.5 py-2 text-xs font-medium text-[#f5f5f7] transition-colors hover:border-[#60a5fa]"
                        >
                          <UserPlus className="h-3.5 w-3.5 text-[#60a5fa]" />
                          <span>Save for friend / family</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleConfirmSave('session_only')}
                          className="px-2 py-1.5 text-xs font-medium text-[#a1a1aa] underline underline-offset-4 hover:text-white"
                        >
                          Use once without saving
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
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
