import React, { useEffect, useRef } from 'react';
import { View, StyleProp, ViewStyle } from 'react-native';
import { useOnboardingTour } from '../context/OnboardingTourContext';

interface TourAnchorProps {
  id: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * Envuelve un control o sección para medir sus coordenadas en pantalla
 * y resaltarlo durante la guía interactiva.
 */
export const TourAnchor: React.FC<TourAnchorProps> = ({ id, children, style }) => {
  const viewRef = useRef<View>(null);
  const { registerAnchor, unregisterAnchor } = useOnboardingTour();

  useEffect(() => {
    registerAnchor(id, viewRef);
    return () => {
      unregisterAnchor(id);
    };
  }, [id, registerAnchor, unregisterAnchor]);

  return (
    <View ref={viewRef} collapsable={false} style={style}>
      {children}
    </View>
  );
};
