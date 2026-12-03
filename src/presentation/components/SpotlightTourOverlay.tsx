import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  Animated,
  BackHandler,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TourStep } from '../constants/tourSteps';
import { COLORS, RADIUS, SPACING } from '../../utils/constants';
import { hapticImpact, hapticSelection } from '../../utils/haptics';

export interface TargetRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ContainerSize {
  width: number;
  height: number;
}

interface SpotlightTourOverlayProps {
  visible: boolean;
  step: TourStep | null;
  stepIndex: number;
  totalSteps: number;
  targetRect: TargetRect | null;
  containerSize: ContainerSize | null;
  overlayRef: React.RefObject<View>;
  onNext: () => void;
  onPrev: () => void;
  onSkip: () => void;
}

const PADDING = 6;

export const SpotlightTourOverlay: React.FC<SpotlightTourOverlayProps> = ({
  visible,
  step,
  stepIndex,
  totalSteps,
  targetRect,
  containerSize,
  overlayRef,
  onNext,
  onPrev,
  onSkip,
}) => {
  const [fadeAnim] = useState(() => new Animated.Value(0));
  const fallbackWindow = Dimensions.get('window');
  const screenWidth = containerSize?.width || fallbackWindow.width;
  const screenHeight = containerSize?.height || fallbackWindow.height;

  useEffect(() => {
    if (!visible) return;
    fadeAnim.setValue(0);
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [visible, stepIndex, fadeAnim]);

  // Cerrar el tour con el botón físico Atrás en Android
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onSkip();
      return true;
    });
    return () => sub.remove();
  }, [visible, onSkip]);

  if (!visible || !step) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === totalSteps - 1;

  // Validar que el elemento esté realmente visible dentro del viewport del contenedor
  const isRectInBounds = Boolean(
    targetRect &&
      targetRect.width > 4 &&
      targetRect.height > 4 &&
      targetRect.height < screenHeight * 0.68 &&
      targetRect.y + targetRect.height > 12 &&
      targetRect.y < screenHeight - 12 &&
      targetRect.x + targetRect.width > 0 &&
      targetRect.x < screenWidth
  );

  const holeX = isRectInBounds && targetRect ? Math.max(4, targetRect.x - PADDING) : 0;
  const holeY = isRectInBounds && targetRect ? Math.max(4, targetRect.y - PADDING) : 0;
  const holeRight =
    isRectInBounds && targetRect
      ? Math.min(screenWidth - 4, targetRect.x + targetRect.width + PADDING)
      : 0;
  const holeBottom =
    isRectInBounds && targetRect
      ? Math.min(screenHeight - 4, targetRect.y + targetRect.height + PADDING)
      : 0;
  const holeW = Math.max(0, holeRight - holeX);
  const holeH = Math.max(0, holeBottom - holeY);
  const hasSpotlight = isRectInBounds && holeW > 8 && holeH > 8;

  const spaceBelow = screenHeight - holeBottom;
  const spaceAbove = holeY;
  const cardEstimatedHeight = 196;

  let cardTop: number;
  let arrowPosition: 'top' | 'bottom' | 'none' = 'none';

  if (!hasSpotlight) {
    cardTop = Math.max(64, (screenHeight - cardEstimatedHeight) / 2);
    arrowPosition = 'none';
  } else if (spaceBelow >= cardEstimatedHeight + 24) {
    cardTop = holeBottom + 14;
    arrowPosition = 'top';
  } else if (spaceAbove >= cardEstimatedHeight + 24) {
    cardTop = Math.max(40, holeY - cardEstimatedHeight - 14);
    arrowPosition = 'bottom';
  } else {
    cardTop = Math.max(56, (screenHeight - cardEstimatedHeight) / 2);
    arrowPosition = 'none';
  }

  const cardHorizontalMargin = 18;
  const arrowCenterX = hasSpotlight
    ? Math.max(
        cardHorizontalMargin + 18,
        Math.min(screenWidth - cardHorizontalMargin - 34, holeX + holeW / 2 - 8)
      )
    : screenWidth / 2 - 8;

  return (
    <View
      ref={overlayRef}
      collapsable={false}
      style={styles.root}
      pointerEvents="auto"
    >
      {/* Fondo oscurecido con ventana exacta centrada sobre el control */}
      {hasSpotlight ? (
        <>
          <View style={[styles.backdrop, { top: 0, left: 0, right: 0, height: holeY }]} />
          <View
            style={[
              styles.backdrop,
              { top: holeY, left: 0, width: holeX, height: holeH },
            ]}
          />
          <View
            style={[
              styles.backdrop,
              {
                top: holeY,
                left: holeRight,
                right: 0,
                height: holeH,
              },
            ]}
          />
          <View
            style={[
              styles.backdrop,
              { top: holeBottom, left: 0, right: 0, bottom: 0 },
            ]}
          />

          {/* Marco luminoso nítido alrededor del control enfocado */}
          <View
            pointerEvents="none"
            style={[
              styles.highlightOuter,
              {
                top: holeY - 2,
                left: holeX - 2,
                width: holeW + 4,
                height: holeH + 4,
              },
            ]}
          >
            <View style={styles.highlightInner} />
          </View>
        </>
      ) : (
        <View style={[styles.backdrop, StyleSheet.absoluteFill]} />
      )}

      {/* Tarjeta flotante de guía */}
      <Animated.View
        style={[
          styles.tooltipWrapper,
          {
            top: cardTop,
            left: cardHorizontalMargin,
            right: cardHorizontalMargin,
            opacity: fadeAnim,
          },
        ]}
      >
        {arrowPosition === 'top' && (
          <View
            style={[
              styles.arrowUp,
              { left: arrowCenterX - cardHorizontalMargin },
            ]}
          />
        )}

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.stepBadge}>
              <Ionicons name={step.icon} size={15} color={COLORS.primary} />
              <Text style={styles.stepBadgeText}>
                Paso {stepIndex + 1} de {totalSteps}
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => {
                hapticSelection();
                onSkip();
              }}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={styles.skipText}>Omitir</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.dotsRow}>
            {Array.from({ length: totalSteps }).map((_, idx) => (
              <View
                key={idx}
                style={[
                  styles.dot,
                  idx === stepIndex && styles.dotActive,
                  idx < stepIndex && styles.dotCompleted,
                ]}
              />
            ))}
          </View>

          <Text style={styles.title}>{step.title}</Text>
          <Text style={styles.description}>{step.description}</Text>

          <View style={styles.actionsRow}>
            {!isFirst ? (
              <TouchableOpacity
                style={styles.prevBtn}
                onPress={() => {
                  hapticSelection();
                  onPrev();
                }}
                activeOpacity={0.8}
              >
                <Ionicons name="arrow-back" size={16} color={COLORS.textSecondary} />
                <Text style={styles.prevBtnText}>Atrás</Text>
              </TouchableOpacity>
            ) : (
              <View />
            )}

            <TouchableOpacity
              style={styles.nextBtn}
              onPress={() => {
                hapticImpact(isLast ? 'medium' : 'light');
                onNext();
              }}
              activeOpacity={0.88}
            >
              <Text style={styles.nextBtnText}>
                {isLast ? '¡Listo!' : 'Siguiente'}
              </Text>
              <Ionicons
                name={isLast ? 'checkmark-circle' : 'arrow-forward'}
                size={16}
                color="#FFFFFF"
              />
            </TouchableOpacity>
          </View>
        </View>

        {arrowPosition === 'bottom' && (
          <View
            style={[
              styles.arrowDown,
              { left: arrowCenterX - cardHorizontalMargin },
            ]}
          />
        )}
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 99999,
    elevation: 99999,
  },
  backdrop: {
    position: 'absolute',
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
  },
  highlightOuter: {
    position: 'absolute',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#60A5FA',
    padding: 1,
    shadowColor: '#3B82F6',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.75,
    shadowRadius: 10,
    elevation: 10,
  },
  highlightInner: {
    flex: 1,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.92)',
  },
  tooltipWrapper: {
    position: 'absolute',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 20,
    elevation: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  stepBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  stepBadgeText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.primary,
  },
  skipText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  dot: {
    height: 4,
    width: 16,
    borderRadius: 2,
    backgroundColor: '#E2E8F0',
  },
  dotActive: {
    width: 28,
    backgroundColor: COLORS.primary,
  },
  dotCompleted: {
    backgroundColor: '#93C5FD',
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 5,
  },
  description: {
    fontSize: 13.5,
    lineHeight: 19,
    color: COLORS.textSecondary,
    marginBottom: 16,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  prevBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    backgroundColor: '#F1F5F9',
  },
  prevBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: RADIUS.md,
  },
  nextBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  arrowUp: {
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderBottomWidth: 9,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#FFFFFF',
    marginBottom: -1,
  },
  arrowDown: {
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderTopWidth: 9,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#FFFFFF',
    marginTop: -1,
  },
});
