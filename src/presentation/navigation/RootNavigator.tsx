import React from 'react';
import { View, ActivityIndicator } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import {
  createNativeStackNavigator,
  NativeStackNavigationProp,
} from '@react-navigation/native-stack';

import { useAuth } from '../context/AuthContext';
import { LoginScreen } from '../../screens/LoginScreen';
import { ClientHomeScreen } from '../../screens/ClientHomeScreen';
import { OrderListScreen } from '../../screens/OrderListScreen';
import { CreateOrderScreen } from '../../screens/CreateOrderScreen';
import { OrderDetailScreen } from '../../screens/OrderDetailScreen';
import { RouteSummaryModalOrScreen } from '../../screens/RouteSummaryModalOrScreen';
import { MapRouteScreen } from '../../screens/MapRouteScreen';
import { CustomerListScreen } from '../../screens/CustomerListScreen';
import { CustomerFormScreen } from '../../screens/CustomerFormScreen';
import { ProductListScreen } from '../../screens/ProductListScreen';
import { ProductFormScreen } from '../../screens/ProductFormScreen';
import { DriverListScreen } from '../../screens/DriverListScreen';
import { ProfileScreen } from '../../screens/ProfileScreen';
import { CatalogRestScreen } from '../screens/CatalogRestScreen';
import { AnalyticsDashboardScreen } from '../screens/AnalyticsDashboardScreen';
import { COLORS } from '../../utils/constants';

export type RootStackParamList = {
  LoginScreen: undefined;
  ClientHomeScreen: { tab?: 'CATALOG' | 'ORDERS' | 'ORDER' | 'HISTORY' } | undefined;
  ProfileScreen: undefined;
  OrderListScreen: undefined;
  CreateOrderScreen:
    | {
        initialCustomerId?: string;
        initialLatitude?: number;
        initialLongitude?: number;
        prefilledProductName?: string;
        prefilledProductPrice?: number;
      }
    | undefined;
  OrderDetailScreen: { orderId: string };
  RouteSummaryModalOrScreen: undefined;
  MapRouteScreen:
    | { highlightOrderId?: string; placePinForOrderId?: string }
    | undefined;
  CustomerListScreen: undefined;
  CustomerFormScreen: { customerId?: string } | undefined;
  ProductListScreen: undefined;
  ProductFormScreen: { productId?: string } | undefined;
  DriverListScreen: undefined;
  CatalogRestScreen: undefined;
  AnalyticsDashboardScreen: undefined;
};

export type RootNavigationProp = NativeStackNavigationProp<RootStackParamList>;

const Stack = createNativeStackNavigator<RootStackParamList>();

export const RootNavigator: React.FC = () => {
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: COLORS.background,
        }}
      >
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  // Sin sesión autenticada: acceso restringido exclusivamente a LoginScreen
  if (!isAuthenticated || !user) {
    return (
      <NavigationContainer key="guest-navigation-container">
        <Stack.Navigator
          screenOptions={{
            headerShown: false,
            animation: 'fade',
          }}
        >
          <Stack.Screen name="LoginScreen" component={LoginScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    );
  }

  // Rol CLIENT: portal de cliente sin acceso a módulos operativos ni administración
  if (user.role === 'CLIENT') {
    return (
      <NavigationContainer key={`client-navigation-container-${user.id}`}>
        <Stack.Navigator
          screenOptions={{
            headerShown: false,
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="ClientHomeScreen" component={ClientHomeScreen} />
          <Stack.Screen name="ProfileScreen" component={ProfileScreen} />
          <Stack.Screen name="CatalogRestScreen" component={CatalogRestScreen} />
          <Stack.Screen name="CreateOrderScreen" component={CreateOrderScreen} />
          <Stack.Screen name="OrderDetailScreen" component={OrderDetailScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    );
  }

  // Rol DISTRIBUTOR: operación en ruta sin acceso a módulos exclusivos de administración
  if (user.role === 'DISTRIBUTOR') {
    return (
      <NavigationContainer key={`distributor-navigation-container-${user.id}`}>
        <Stack.Navigator
          initialRouteName="MapRouteScreen"
          screenOptions={{
            headerShown: false,
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="MapRouteScreen" component={MapRouteScreen} />
          <Stack.Screen name="OrderListScreen" component={OrderListScreen} />
          <Stack.Screen name="OrderDetailScreen" component={OrderDetailScreen} />
          <Stack.Screen
            name="RouteSummaryModalOrScreen"
            component={RouteSummaryModalOrScreen}
            options={{
              animation: 'slide_from_bottom',
            }}
          />
          <Stack.Screen name="ProfileScreen" component={ProfileScreen} />
          <Stack.Screen name="CatalogRestScreen" component={CatalogRestScreen} />
          <Stack.Screen
            name="CreateOrderScreen"
            component={CreateOrderScreen}
            options={{
              animation: 'slide_from_bottom',
            }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    );
  }

  // Rol ADMIN: inicia directamente en Pedidos (operación + KPIs) con acceso total
  return (
    <NavigationContainer key={`admin-navigation-container-${user.id}`}>
      <Stack.Navigator
        initialRouteName="OrderListScreen"
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="OrderListScreen" component={OrderListScreen} />
        <Stack.Screen name="MapRouteScreen" component={MapRouteScreen} />
        <Stack.Screen name="CustomerListScreen" component={CustomerListScreen} />
        <Stack.Screen name="CustomerFormScreen" component={CustomerFormScreen} />
        <Stack.Screen name="ProductListScreen" component={ProductListScreen} />
        <Stack.Screen name="ProductFormScreen" component={ProductFormScreen} />
        <Stack.Screen name="DriverListScreen" component={DriverListScreen} />
        <Stack.Screen name="ProfileScreen" component={ProfileScreen} />
        <Stack.Screen
          name="CreateOrderScreen"
          component={CreateOrderScreen}
          options={{
            animation: 'slide_from_bottom',
          }}
        />
        <Stack.Screen name="OrderDetailScreen" component={OrderDetailScreen} />
        <Stack.Screen
          name="RouteSummaryModalOrScreen"
          component={RouteSummaryModalOrScreen}
          options={{
            animation: 'slide_from_bottom',
          }}
        />
        <Stack.Screen name="CatalogRestScreen" component={CatalogRestScreen} />
        <Stack.Screen
          name="AnalyticsDashboardScreen"
          component={AnalyticsDashboardScreen}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
};
