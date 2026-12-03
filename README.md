# Gestor de Rutas

Aplicación móvil de gestión operativa de pedidos, distribución local, catálogo de productos, cartera de clientes, ruteo GPS por calles, control de carga y ventas al paso, desarrollada con **React Native**, **TypeScript** y **Expo SDK 52**.

- **Tipo de proyecto:** Desarrollo individual.
- **Autor:** Marco (`@lederstream`).
- **Repositorio:** `https://github.com/lederstream/gestor_rutas_app_mobile`
- **Arquitectura:** Separación por capas (`domain`, `infrastructure`, `presentation`) con enfoque **offline-first** sobre SQLite (`expo-sqlite`).

---

## 1. Requisitos del Entorno

- **Node.js:** v18 LTS, v20 LTS o v22 LTS.
- **npm:** v9 o superior.
- **Expo Go (SDK 52):** Instalado en dispositivo físico Android/iOS o emulador Android configurado.
- **EAS CLI (para compilar `.apk` / `.aab`):** `npm install -g eas-cli`.
- **Variables de entorno (para autenticación y respaldo remoto):** Archivo `.env` basado en `.env.example`.

---

## 2. Instalación y Ejecución

1. Clonar el repositorio e ingresar a la carpeta del proyecto:
   ```bash
   git clone https://github.com/lederstream/gestor_rutas_app_mobile.git
   cd gestor_rutas_app_mobile
   ```
2. Instalar dependencias:
   ```bash
   npm install
   ```
3. Configurar variables de entorno copiando la plantilla:
   ```bash
   cp .env.example .env
   ```
4. Verificar compilación estricta de TypeScript, pruebas unitarias y salud de Expo:
   ```bash
   npx tsc --noEmit
   npm test
   npx expo-doctor
   ```
5. Iniciar el servidor de desarrollo de Expo:
   ```bash
   npm start
   ```
   - Modo túnel para redes con restricciones de firewall: `npm run tunnel`
   - Emulador Android local: `npm run android`

### Compilación de APK para Android con EAS Build

Los perfiles de compilación están definidos en `eas.json` (`preview` genera un archivo `.apk` instalable directamente en Android y `production` genera un `.aab` para Google Play Store):

1. Instalar EAS CLI globalmente e iniciar sesión con tu cuenta de Expo:
   ```bash
   npm install -g eas-cli
   eas login
   ```
2. Sincronizar las variables de entorno de Firebase hacia el perfil `preview` en EAS (necesario la primera vez o cuando cambie `.env`):
   ```bash
   eas env:push preview --path .env --force
   ```
3. Generar el archivo `.apk` en los servidores de Expo:
   ```bash
   eas build --platform android --profile preview
   ```
   - Si actualizaste dependencias nativas, íconos o fuentes, añade `--clear-cache` para forzar una compilación limpia:
     ```bash
     eas build --platform android --profile preview --clear-cache
     ```
4. Al finalizar la compilación, EAS mostrará un enlace directo y un código QR en el panel de Expo para descargar e instalar el `.apk` en cualquier dispositivo Android.

---

## 3. Estructura del Proyecto

```text
assets/
├── icon.png                                  # Ícono principal de la aplicación (1024x1024)
├── adaptive-icon.png                         # Ícono adaptativo Android (1024x1024)
├── splash-icon.png                           # Imagen de pantalla de carga
└── fonts/
    └── ionicons.ttf                          # Fuente Ionicons embebida para builds nativos (.apk / .aab)

src/
├── domain/                                   # Entidades, contratos y reglas de negocio puras
│   ├── models/
│   │   ├── Order.ts                          # Pedidos, estados, calificación y métricas
│   │   ├── Product.ts                        # Catálogo local (weightKg, isReturnable)
│   │   ├── Customer.ts                       # Cartera de clientes (hogar / negocio)
│   │   ├── User.ts                           # Usuarios, roles y capacidad vehicular
│   │   ├── ExternalProduct.ts                # Modelo tipado del catálogo remoto REST
│   │   └── Analytics.ts                      # Modelos de telemetría y reportes operativos
│   ├── repositories/
│   │   └── IOrderRepository.ts               # Contrato desacoplado de persistencia local
│   └── services/
│       └── dispatchEngine.ts                 # Matriz de seguridad de carga, peso en kg y auto-despacho
│
├── infrastructure/                           # SQLite, APIs REST externas y servicios de red
│   ├── database/
│   │   └── sqliteClient.ts                   # Base SQLite (WAL), tablas y migraciones incrementales
│   ├── repositories/
│   │   └── SQLiteOrderRepository.ts          # CRUD completo sobre expo-sqlite y cola de respaldo
│   ├── firebase/
│   │   └── firebaseConfig.ts                 # Inicialización vía variables de entorno
│   └── services/
│       ├── catalogApiService.ts              # Consumo REST GET de catálogo externo (timeout 8 s)
│       ├── osrmRoutingService.ts             # Consumo REST GET a OSRM para ruta real por calles y ETA
│       ├── weatherApiService.ts              # Consumo REST GET a Open-Meteo para clima real en ruta
│       ├── geocodingService.ts               # Geocodificación externa (OpenStreetMap Nominatim)
│       ├── districtService.ts                # Gestión de zonas y distritos de cobertura
│       ├── truckInventoryService.ts          # Stock físico a bordo por turno y autoventa
│       ├── analyticsService.ts               # Telemetría de sesiones y embudo en SQLite local
│       ├── behaviorSimulatorService.ts       # Simulador aislado de 100 clientes y motor de consejos
│       ├── firebaseAuthService.ts            # Autenticación, verificación y recuperación de clave
│       ├── firestoreOrderService.ts          # Respaldo remoto de pedidos en tiempo real
│       ├── firestoreCatalogService.ts        # Sincronización de productos, clientes y flota
│       ├── firebaseStorageService.ts         # Respaldo de fotografías y comprobantes
│       └── orderSyncService.ts               # Sincronización idempotente con bloqueo de concurrencia
│
├── presentation/                             # Contextos de estado, navegación y módulos visuales
│   ├── context/                              # AuthContext, OrderContext, ProductContext, CustomerContext, OnboardingTourContext
│   ├── navigation/
│   │   └── RootNavigator.tsx                 # Navegación tipada por pila con aislamiento por rol
│   ├── screens/
│   │   ├── CatalogRestScreen.tsx             # Catálogo en línea REST (carga, listado, error y reintento)
│   │   └── AnalyticsDashboardScreen.tsx      # Analítica operativa y simulador aislado (ADMIN)
│   ├── components/
│   │   ├── SyncStatusBar.tsx                 # Estado de red y respaldo automático
│   │   ├── EvidencePickerCard.tsx            # Captura/selección fotográfica optimizada
│   │   ├── ClientCartModal.tsx               # Carrito modular con sugerencias de complementos
│   │   ├── DistrictManagerModal.tsx          # Administración modular de zonas de cobertura
│   │   ├── QuickStreetSaleModal.tsx          # Registro rápido de venta al paso (autoventa)
│   │   ├── SpotlightTourOverlay.tsx          # Guía interactiva paso a paso por rol
│   │   └── AppErrorBoundary.tsx              # Captura preventiva de errores de interfaz
│   └── constants/
│       └── tourSteps.ts                      # Pasos de guía interactiva por rol
│
├── screens/                                  # Pantallas operativas (Login, Pedidos, Mapa, Cliente, Flota, Perfil)
├── components/                               # Componentes base (Header, CustomInput, CustomButton, FloatingBottomDock)
└── utils/                                    # Tokens visuales, formateadores, hápticos, optimizador y seguridad

scripts/
└── run-tests.mjs                             # Suite de 9 pruebas unitarias automatizadas (node:test)

firestore.rules                               # Reglas de seguridad RBAC en Cloud Firestore
storage.rules                                 # Reglas de seguridad para evidencias en Firebase Storage
eas.json                                      # Perfiles de compilación Android/iOS (preview .apk / production .aab)
.env.example                                  # Plantilla de variables de entorno de Firebase
```

---

## 4. Funcionalidades Implementadas

- **Persistencia local real con SQLite (`expo-sqlite`):**
  - Base de datos `gestor_rutas.db` en modo WAL con tabla `orders` (`id`, `clienteNombre`, `producto`, `cantidad`, `precio`, `estado` en `'PENDIENTE'`, `'EN_PROCESO'`, `'ENTREGADO'`, `'CANCELADO'`, `fechaRegistro` y columnas operativas extendidas).
  - CRUD completo desde `SQLiteOrderRepository` con persistencia garantizada tras cierre y reinicio total de la aplicación.
- **Sincronización híbrida con Firebase y control de acceso por roles (RBAC):**
  - **Firebase Auth:** inicio de sesión, registro con verificación automática de correo electrónico y recuperación de contraseña.
  - **Cloud Firestore y Firebase Storage:** respaldo automático e idempotente de pedidos, catálogo, clientes, flota y evidencias fotográficas desde la cola local cuando hay conexión, protegido con `firestore.rules` y `storage.rules`.
  - **Tres perfiles aislados:** `ADMIN` (gestión completa de pedidos, flota, catálogo, clientes, distritos y analítica), `DISTRIBUTOR` (hoja de ruta asignada, mapa GPS, control de carga a bordo y ventas al paso) y `CLIENT` (catálogo, carrito persistente, seguimiento, cancelación de pedidos pendientes y calificación 1–5 estrellas).
- **Consumo de APIs REST externas (`GET`):**
  - **Catálogo en línea (`CatalogRestScreen` + `catalogApiService.ts`):** botón visible **Cargar productos / Actualizar**, indicador de carga (`ActivityIndicator`), listado renderizado, manejo de error con botón **Reintentar** y prellenado directo al formulario de pedidos.
  - **Ruteo real por calles (`osrmRoutingService.ts`):** consulta a OSRM (`router.project-osrm.org`) para trazar la ruta real sobre las calles en el mapa Leaflet y calcular distancia manejada y tiempo estimado (con respaldo offline automático).
  - **Clima en ruta (`weatherApiService.ts`):** consulta a Open-Meteo (`api.open-meteo.com`) mostrando temperatura, condición climática, viento y aviso operativo para el repartidor.
  - **Geocodificación (`geocodingService.ts`):** resolución de direcciones mediante OpenStreetMap Nominatim.
- **Navegación por roles y experiencia limpia:**
  - Acceso (`LoginScreen`), portal de cliente (`ClientHomeScreen` con buscador, carrito persistente, horario visible, cancelación de pedidos pendientes y calificación 1–5 estrellas), listado de pedidos (`OrderListScreen` con filtros clicables), creación (`CreateOrderScreen`), detalle/edición (`OrderDetailScreen`), mapa operativo (`MapRouteScreen`), liquidación y carga (`RouteSummaryModalOrScreen`), gestión de clientes/productos/flota y perfil (`ProfileScreen`).
- **Validaciones, seguridad y lógica logística:**
  - Validaciones inline con mensajes en rojo bajo inputs (`CustomInput`), confirmación `Alert` antes de eliminar registros, sanitización de enlaces `tel:` y `wa.me` (`security.ts`), contraseñas fuertes, endurecimiento de WebViews y reglas RBAC (`firestore.rules`, `storage.rules`).
  - Motor de despacho (`dispatchEngine.ts`) con compatibilidad de carga (Gas GLP exclusivo, Limpieza aislada de alimentos, Agua y Panadería consolidables), validación de peso activo en kg, stock a bordo por turno (`truckInventoryService.ts`) y registro rápido de **Venta al paso** (`QuickStreetSaleModal`).

---

## 5. Guía Paso a Paso para Pruebas Técnicas

### A. Prueba del CRUD Local con SQLite (y persistencia tras reinicio)

1. Abre la aplicación e inicia sesión con una cuenta `ADMIN`.
2. **Crear:** Desde el listado de pedidos pulsa **+** (`CreateOrderScreen`), selecciona un cliente o llena los campos manuales (dejar un campo vacío muestra el aviso en rojo bajo el input), agrega al menos un producto y confirma.
3. **Ver detalle y Editar:** Toca el pedido en `OrderListScreen` para abrir `OrderDetailScreen`, pulsa **Editar Datos del Despacho**, modifica dirección o prioridad y guarda.
4. **Verificar persistencia tras reinicio completo:** Activa Modo Avión, cierra por completo la aplicación desde el administrador de tareas del sistema y vuelve a abrirla: el pedido y sus cambios siguen visibles desde `gestor_rutas.db`.
5. **Eliminar:** Desde `OrderDetailScreen`, pulsa el ícono de papelera en la cabecera, confirma en el diálogo `Alert` y verifica que el registro desaparece y no reaparece al reiniciar.

### B. Prueba del Consumo REST (`GET`)

1. Abre **Catálogo Online** (`CatalogRestScreen`) desde la pestaña de catálogo/productos.
2. Verifica el estado de carga (`ActivityIndicator`), el listado de productos y el botón superior **Actualizar / Cargar productos**.
3. Activa Modo Avión y pulsa **Actualizar**: comprueba el mensaje claro de error y el botón **Reintentar**.
4. Reactiva internet, pulsa **Reintentar** para recuperar el listado y prueba **+ Pedir ahora**.
5. Abre **Mapa** (`MapRouteScreen`) con conexión activa para verificar el trazo azul real por calles (OSRM), el tiempo estimado en la tarjeta inferior y la píldora superior de clima en vivo (Open-Meteo).

### C. Verificación Automatizada

```bash
npx tsc --noEmit
npm test
npx expo-doctor
```

Resultado esperado: `0` errores de TypeScript, `9/9` pruebas unitarias aprobadas y `18/18` validaciones de Expo sin alertas.

---

## 6. Funcionalidades Pendientes

- Validación multi-dispositivo en producción de los módulos base de respaldo en la nube, almacenamiento cifrado nativo (`expo-secure-store`) y protección con Firebase App Check.
- Inicio de sesión con Google (`Google Sign-In`) y modo invitado para explorar el catálogo antes de autenticarse.
- Notificaciones push nativas (`expo-notifications` + FCM) ante cambios de estado y seguimiento en mapa del repartidor para el cliente.
- Funciones de servidor (Cloud Functions) para comprobantes digitales (PDF/WhatsApp), sincronización en vivo del stock a bordo por unidad y cuenta corriente de envases retornables.
- Pantalla de Política de Privacidad, eliminación de cuenta desde Perfil (requisito de Google Play / App Store), monitoreo de fallos en producción (Sentry / Crashlytics), actualizaciones OTA (`expo-updates`) y publicación firmada AAB en tiendas mediante EAS Build.
