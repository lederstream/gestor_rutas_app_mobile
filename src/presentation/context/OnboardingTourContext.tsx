import React, {
  createContext,
  useContext,
  useRef,
  useState,
  useCallback,
  useEffect,
} from 'react';
import { View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from './AuthContext';
import { TourStep } from '../constants/tourSteps';
import {
  SpotlightTourOverlay,
  TargetRect,
  ContainerSize,
} from '../components/SpotlightTourOverlay';

const TOUR_STORAGE_PREFIX = '@gestor_rutas_tour_done_v1_';

interface OnboardingTourContextType {
  registerAnchor: (id: string, ref: React.RefObject<View>) => void;
  unregisterAnchor: (id: string) => void;
  startTourIfFirstTime: (
    tourKey: string,
    steps: TourStep[],
    onBeforeStart?: () => void
  ) => void;
  startTourNow: (
    tourKey: string,
    steps: TourStep[],
    onBeforeStart?: () => void
  ) => void;
  requestReplayTour: () => Promise<void>;
  replayNonce: number;
  isTourActive: boolean;
}

const OnboardingTourContext = createContext<OnboardingTourContextType | undefined>(
  undefined
);

export const OnboardingTourProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user, isAuthenticated } = useAuth();
  const anchorsRef = useRef<Map<string, React.RefObject<View>>>(new Map());
  const overlayRef = useRef<View>(null);

  const [activeTourKey, setActiveTourKey] = useState<string | null>(null);
  const [steps, setSteps] = useState<TourStep[]>([]);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [containerSize, setContainerSize] = useState<ContainerSize | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [replayNonce, setReplayNonce] = useState(0);

  const isVisibleRef = useRef(false);
  const completedSessionKeysRef = useRef<Set<string>>(new Set());
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isVisibleRef.current = isVisible;
  }, [isVisible]);

  const getStorageKey = useCallback(
    (tourKey: string) => {
      const uid = user?.id || 'guest';
      const role = user?.role || 'CLIENT';
      return `${TOUR_STORAGE_PREFIX}${uid}_${role}_${tourKey}`;
    },
    [user?.id, user?.role]
  );

  // Cerrar tour si se cierra la sesión o cambia el usuario
  useEffect(() => {
    if (!isAuthenticated) {
      isVisibleRef.current = false;
      setIsVisible(false);
      setActiveTourKey(null);
      setSteps([]);
      setStepIndex(0);
      setTargetRect(null);
    }
  }, [isAuthenticated, user?.id]);

  useEffect(() => {
    return () => {
      if (pendingTimerRef.current) {
        clearTimeout(pendingTimerRef.current);
      }
    };
  }, []);

  const registerAnchor = useCallback((id: string, ref: React.RefObject<View>) => {
    anchorsRef.current.set(id, ref);
  }, []);

  const unregisterAnchor = useCallback((id: string) => {
    anchorsRef.current.delete(id);
  }, []);

  /**
   * Mide simultáneamente el origen del overlay y el del botón objetivo en
   * coordenadas de ventana para cancelar cualquier desfase por StatusBar o Notch.
   */
  const measureStep = useCallback((step: TourStep | undefined) => {
    if (!step) {
      setTargetRect(null);
      return;
    }

    const anchorRef = anchorsRef.current.get(step.id);
    if (!anchorRef?.current) {
      setTargetRect(null);
      return;
    }

    try {
      const measureTarget = (ox: number, oy: number, ow?: number, oh?: number) => {
        if (ow && oh && ow > 0 && oh > 0) {
          setContainerSize({ width: ow, height: oh });
        }
        anchorRef.current?.measureInWindow((tx, ty, tw, th) => {
          if (tw > 0 && th > 0) {
            setTargetRect({
              x: tx - ox,
              y: ty - oy,
              width: tw,
              height: th,
            });
          } else {
            setTargetRect(null);
          }
        });
      };

      if (overlayRef.current) {
        overlayRef.current.measureInWindow((ox, oy, ow, oh) => {
          measureTarget(ox, oy, ow, oh);
        });
      } else {
        measureTarget(0, 0);
      }
    } catch {
      setTargetRect(null);
    }
  }, []);

  // Doble medición sincronizada con el ciclo de layout tras cambiar de paso
  useEffect(() => {
    if (!isVisible || steps.length === 0) return;
    const current = steps[stepIndex];
    let rafId = requestAnimationFrame(() => {
      measureStep(current);
    });
    const settleTimer = setTimeout(() => {
      measureStep(current);
    }, 140);
    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(settleTimer);
    };
  }, [isVisible, steps, stepIndex, measureStep]);

  const markTourCompleted = useCallback(
    async (tourKey: string | null) => {
      if (!tourKey) return;
      try {
        await AsyncStorage.setItem(getStorageKey(tourKey), '1');
      } catch {
        // Ignorar fallo de escritura local
      }
    },
    [getStorageKey]
  );

  const launchTour = useCallback(
    (
      tourKey: string,
      tourSteps: TourStep[],
      delayMs: number,
      onBeforeStart?: () => void
    ) => {
      if (tourSteps.length === 0) return;
      if (pendingTimerRef.current) {
        clearTimeout(pendingTimerRef.current);
      }
      onBeforeStart?.();
      pendingTimerRef.current = setTimeout(() => {
        setActiveTourKey(tourKey);
        setSteps(tourSteps);
        setStepIndex(0);
        setTargetRect(null);
        isVisibleRef.current = true;
        setIsVisible(true);
      }, delayMs);
    },
    []
  );

  const startTourIfFirstTime = useCallback(
    async (
      tourKey: string,
      tourSteps: TourStep[],
      onBeforeStart?: () => void
    ) => {
      if (!isAuthenticated || !user || isVisibleRef.current) return;
      const storageKey = getStorageKey(tourKey);
      if (completedSessionKeysRef.current.has(storageKey)) return;
      try {
        const seen = await AsyncStorage.getItem(storageKey);
        if (!seen && !completedSessionKeysRef.current.has(storageKey)) {
          launchTour(tourKey, tourSteps, 600, onBeforeStart);
        }
      } catch {
        // Continuar sin bloquear la pantalla
      }
    },
    [isAuthenticated, user, getStorageKey, launchTour]
  );

  const startTourNow = useCallback(
    (tourKey: string, tourSteps: TourStep[], onBeforeStart?: () => void) => {
      launchTour(tourKey, tourSteps, 200, onBeforeStart);
    },
    [launchTour]
  );

  const requestReplayTour = useCallback(async () => {
    if (!user) return;
    const roleTourKeys = ['client_home', 'distributor_map', 'admin_orders'];
    roleTourKeys.forEach((k) => {
      completedSessionKeysRef.current.delete(getStorageKey(k));
    });
    try {
      await Promise.all(
        roleTourKeys.map((k) => AsyncStorage.removeItem(getStorageKey(k)))
      );
    } catch {
      // Ignorar error de limpieza
    }
    setReplayNonce((n) => n + 1);
  }, [user, getStorageKey]);

  const handleCloseAndSave = useCallback(() => {
    if (activeTourKey) {
      completedSessionKeysRef.current.add(getStorageKey(activeTourKey));
    }
    isVisibleRef.current = false;
    setIsVisible(false);
    setTargetRect(null);
    markTourCompleted(activeTourKey);
  }, [activeTourKey, getStorageKey, markTourCompleted]);

  const handleNext = useCallback(() => {
    if (stepIndex + 1 < steps.length) {
      setStepIndex((prev) => prev + 1);
    } else {
      handleCloseAndSave();
    }
  }, [stepIndex, steps.length, handleCloseAndSave]);

  const handlePrev = useCallback(() => {
    if (stepIndex > 0) {
      setStepIndex((prev) => prev - 1);
    }
  }, [stepIndex]);

  return (
    <OnboardingTourContext.Provider
      value={{
        registerAnchor,
        unregisterAnchor,
        startTourIfFirstTime,
        startTourNow,
        requestReplayTour,
        replayNonce,
        isTourActive: isVisible,
      }}
    >
      <View style={{ flex: 1 }}>
        {children}
        <SpotlightTourOverlay
          visible={isVisible}
          step={steps[stepIndex] || null}
          stepIndex={stepIndex}
          totalSteps={steps.length}
          targetRect={targetRect}
          containerSize={containerSize}
          overlayRef={overlayRef}
          onNext={handleNext}
          onPrev={handlePrev}
          onSkip={handleCloseAndSave}
        />
      </View>
    </OnboardingTourContext.Provider>
  );
};

export const useOnboardingTour = (): OnboardingTourContextType => {
  const ctx = useContext(OnboardingTourContext);
  if (!ctx) {
    throw new Error('useOnboardingTour debe usarse dentro de OnboardingTourProvider');
  }
  return ctx;
};
