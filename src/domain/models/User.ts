import { ProductCategory } from './Order';

export type UserRole = 'ADMIN' | 'DISTRIBUTOR' | 'CLIENT';
export type VehicleAvailabilityStatus = 'AVAILABLE' | 'ON_ROUTE' | 'MAINTENANCE';

export interface User {
  id: string;
  username: string;
  name: string;
  phone: string;
  role: UserRole;
  email?: string;
  avatar?: string;
  vehicleInfo?: string;
  driverCode?: string;
  specialtyCategory?: ProductCategory;
  specialtyLabel?: string;
  allowedCategories?: ProductCategory[];
  maxWeightKg?: number;
  maxStops?: number;
  availabilityStatus?: VehicleAvailabilityStatus;
  hasSealedCompartment?: boolean;
  customerId?: string;
  deliveryAddress?: string;
  district?: string;
  addressReference?: string;
  latitude?: number;
  longitude?: number;
  hasConfirmedPin?: boolean;
  emailVerified?: boolean;
}

export interface UserAccount extends User {
  password?: string;
}

// Directorio inicial de unidades y perfiles operativos (sin credenciales almacenadas en código)
export const REGISTERED_ACCOUNTS: UserAccount[] = [
  {
    id: 'user-dist-1',
    username: 'distribuidor',
    email: 'carlos@distribucion.com',
    name: 'Carlos Mendoza',
    phone: '987111222',
    role: 'DISTRIBUTOR',
    vehicleInfo: 'Camión 02 (Placa BZ-492)',
    driverCode: 'DIST-01',
    specialtyCategory: 'WATER',
    specialtyLabel: 'Distribuidor de Agua Purificada',
    allowedCategories: ['WATER', 'BAKERY'],
    maxWeightKg: 1200,
    maxStops: 25,
    availabilityStatus: 'AVAILABLE',
    hasSealedCompartment: false,
  },
  {
    id: 'user-dist-2',
    username: 'dist_gas',
    email: 'manuel@gasdistribucion.com',
    name: 'Manuel Choque',
    phone: '952334455',
    role: 'DISTRIBUTOR',
    vehicleInfo: 'Camión 05 (Placa Z1B-890)',
    driverCode: 'DIST-02',
    specialtyCategory: 'GAS',
    specialtyLabel: 'Distribuidor de Gas GLP (Exclusivo)',
    allowedCategories: ['GAS'],
    maxWeightKg: 900,
    maxStops: 20,
    availabilityStatus: 'AVAILABLE',
    hasSealedCompartment: false,
  },
  {
    id: 'user-dist-3',
    username: 'dist_pan',
    email: 'rosa@panaderiadist.com',
    name: 'Rosa Quispe',
    phone: '952889900',
    role: 'DISTRIBUTOR',
    vehicleInfo: 'Furgón 01 (Placa V3A-120)',
    driverCode: 'DIST-03',
    specialtyCategory: 'BAKERY',
    specialtyLabel: 'Distribuidora de Panadería',
    allowedCategories: ['BAKERY', 'WATER'],
    maxWeightKg: 700,
    maxStops: 22,
    availabilityStatus: 'AVAILABLE',
    hasSealedCompartment: false,
  },
  {
    id: 'user-dist-4',
    username: 'dist_limpieza',
    email: 'roberto@limpiezadist.com',
    name: 'Roberto Flores',
    phone: '952778899',
    role: 'DISTRIBUTOR',
    vehicleInfo: 'Camioneta 03 (Placa T2X-450)',
    driverCode: 'DIST-04',
    specialtyCategory: 'CLEANING',
    specialtyLabel: 'Distribuidor de Productos de Limpieza',
    allowedCategories: ['CLEANING'],
    maxWeightKg: 600,
    maxStops: 18,
    availabilityStatus: 'AVAILABLE',
    hasSealedCompartment: false,
  },
];
