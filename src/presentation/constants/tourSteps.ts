import { Ionicons } from '@expo/vector-icons';

export interface TourStep {
  id: string;
  title: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
}

export const CLIENT_TOUR_STEPS: TourStep[] = [
  {
    id: 'client-address',
    title: 'Tu punto de entrega',
    description: 'Toca aquí para fijar tu puerta exacta en el mapa y recibir más rápido.',
    icon: 'location',
  },
  {
    id: 'client-categories',
    title: 'Filtra por rubro',
    description: 'Elige agua, gas, panadería o limpieza. Puedes combinar varios en un pedido.',
    icon: 'grid',
  },
  {
    id: 'client-products',
    title: 'Agrega al carrito',
    description: 'Pulsa Pedir en el producto que necesites y ajusta la cantidad al instante.',
    icon: 'cart',
  },
  {
    id: 'client-orders-tab',
    title: 'Sigue tus pedidos',
    description: 'Revisa tus entregas en camino y sube tu comprobante desde esta pestaña.',
    icon: 'receipt',
  },
];

export const DISTRIBUTOR_TOUR_STEPS: TourStep[] = [
  {
    id: 'dist-status-pill',
    title: 'Resumen de tu ruta',
    description: 'Aquí ves el estado del GPS y cuántas paradas activas tienes hoy.',
    icon: 'navigate',
  },
  {
    id: 'dist-fit-btn',
    title: 'Encuadrar paradas',
    description: 'Toca este botón para centrar todas tus entregas en el mapa de golpe.',
    icon: 'scan',
  },
  {
    id: 'dist-stop-card',
    title: 'Detalle de cada parada',
    description: 'Desde esta tarjeta o los pines abres Google Maps, llamas o confirmas la entrega.',
    icon: 'map',
  },
  {
    id: 'dist-dock',
    title: 'Tu barra de reparto',
    description: 'Alterna entre Mapa, Paradas, Mi Carga y tu Perfil en un toque.',
    icon: 'apps',
  },
];

export const ADMIN_TOUR_STEPS: TourStep[] = [
  {
    id: 'admin-kpis',
    title: 'Control del día',
    description: 'Monitorea pendientes, pedidos en ruta, entregados y el monto por cobrar.',
    icon: 'stats-chart',
  },
  {
    id: 'admin-add-btn',
    title: 'Crear pedido rápido',
    description: 'Pulsa + para registrar un nuevo despacho manual en tres pasos.',
    icon: 'add-circle',
  },
  {
    id: 'admin-filters',
    title: 'Busca y filtra al instante',
    description: 'Filtra por cliente, estado o rubro para ubicar cualquier despacho.',
    icon: 'funnel',
  },
  {
    id: 'admin-dock',
    title: 'Navegación principal',
    description: 'Cambia entre Pedidos, Mapa, Clientes, Catálogo y Menú (flota, zonas y liquidación).',
    icon: 'layers',
  },
];
