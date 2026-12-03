import 'react-native-url-polyfill/auto';
import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { registerRootComponent } from 'expo';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Ionicons } from '@expo/vector-icons';
import { AuthProvider } from './src/presentation/context/AuthContext';
import { OrderProvider } from './src/presentation/context/OrderContext';
import { CustomerProvider } from './src/presentation/context/CustomerContext';
import { ProductProvider } from './src/presentation/context/ProductContext';
import { OnboardingTourProvider } from './src/presentation/context/OnboardingTourContext';
import { AppErrorBoundary } from './src/presentation/components/AppErrorBoundary';
import { RootNavigator } from './src/presentation/navigation/RootNavigator';

export default function App() {
  const [fontsLoaded, fontError] = useFonts(Ionicons.font);

  if (!fontsLoaded && !fontError) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: '#0F172A',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator size="large" color="#38BDF8" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <AppErrorBoundary>
        <AuthProvider>
          <CustomerProvider>
            <ProductProvider>
              <OrderProvider>
                <OnboardingTourProvider>
                  <StatusBar style="auto" />
                  <RootNavigator />
                </OnboardingTourProvider>
              </OrderProvider>
            </ProductProvider>
          </CustomerProvider>
        </AuthProvider>
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}

registerRootComponent(App);
