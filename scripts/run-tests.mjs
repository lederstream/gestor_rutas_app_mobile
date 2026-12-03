import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const rootDir = process.cwd();
const outDir = path.join(rootDir, '.tmp-tests');

// Compilar solo módulos puros de dominio/utilidades/simulación a CommonJS temporal
fs.rmSync(outDir, { recursive: true, force: true });
execSync(
  `npx tsc src/utils/security.ts src/utils/formatters.ts src/domain/services/dispatchEngine.ts src/infrastructure/services/behaviorSimulatorService.ts src/infrastructure/services/osrmRoutingService.ts src/infrastructure/services/weatherApiService.ts --outDir "${outDir}" --module commonjs --target ES2020 --moduleResolution node --esModuleInterop --skipLibCheck`,
  { stdio: 'inherit', cwd: rootDir }
);

const require = createRequire(import.meta.url);
const security = require(path.join(outDir, 'utils', 'security.js'));
const formatters = require(path.join(outDir, 'utils', 'formatters.js'));
const dispatch = require(path.join(outDir, 'domain', 'services', 'dispatchEngine.js'));
const simulator = require(path.join(outDir, 'infrastructure', 'services', 'behaviorSimulatorService.js'));
const osrm = require(path.join(outDir, 'infrastructure', 'services', 'osrmRoutingService.js'));
const weather = require(path.join(outDir, 'infrastructure', 'services', 'weatherApiService.js'));
const { INITIAL_PRODUCTS } = require(path.join(outDir, 'domain', 'models', 'Product.js'));
const { REGISTERED_ACCOUNTS } = require(path.join(outDir, 'domain', 'models', 'User.js'));

test('security: sanitizePhoneDigits y constructores tel:/wa.me bloquean caracteres maliciosos', () => {
  assert.equal(security.sanitizePhoneDigits('+51 987-654-321;ext=1'), '519876543211');
  assert.equal(security.buildTelUrl('987 111 222'), 'tel:987111222');
  assert.equal(security.buildTelUrl('123'), null);
  assert.equal(
    security.buildWhatsAppUrl('987 111 222', 'Hola mundo'),
    'https://wa.me/51987111222?text=Hola%20mundo'
  );
  assert.equal(security.buildWhatsAppUrl('abc', 'Hola'), null);
});

test('security: evaluatePasswordStrength exige al menos 8 caracteres con letras y números', () => {
  assert.equal(security.evaluatePasswordStrength('123456').isValid, false);
  assert.equal(security.evaluatePasswordStrength('abcdefgh').isValid, false);
  assert.equal(security.evaluatePasswordStrength('12345678').isValid, false);

  const good = security.evaluatePasswordStrength('clave2026');
  assert.equal(good.isValid, true);
  assert.equal(good.score, 2);

  const strong = security.evaluatePasswordStrength('RutaSegura2026!');
  assert.equal(strong.isValid, true);
  assert.equal(strong.score, 3);
});

test('formatters: formatCurrency formatea en soles peruanos con dos decimales', () => {
  assert.equal(formatters.formatCurrency(16), 'S/. 16.00');
  assert.equal(formatters.formatCurrency(52.5), 'S/. 52.50');
  assert.equal(formatters.formatCurrency(0), 'S/. 0.00');
});

test('behaviorSimulatorService: genera 100 clientes aislados con métricas coherentes y recomendaciones', () => {
  const sim = simulator.generate100ClientSimulation([], 42);
  assert.equal(sim.clients.length, 100);
  assert.ok(sim.events.length > 500, 'Debe generar suficientes eventos realistas');

  const report = simulator.computeBehavioralReport({
    mode: 'SIMULATED',
    simulation: sim,
  });

  assert.equal(report.totalClients, 100);
  assert.ok(report.totalRevenue > 0);
  assert.ok(report.completedOrders > 0);
  assert.equal(report.funnel.length, 5);
  // El embudo debe ser monótono no creciente
  for (let i = 1; i < report.funnel.length; i++) {
    assert.ok(
      report.funnel[i].count <= report.funnel[i - 1].count,
      `Paso ${i} no debe superar al paso previo`
    );
  }
  assert.ok(report.topProducts.length > 0);
  assert.ok(report.missedDemandSearches.length > 0);
  assert.ok(report.customerSegments.length >= 4);
  assert.ok(report.recommendations.length > 0);
});

test('behaviorSimulatorService: soporta modo REAL sin eventos aún sin lanzar errores', () => {
  const report = simulator.computeBehavioralReport({
    mode: 'REAL',
    realEvents: [],
    realOrders: [],
    realCustomers: [],
  });
  assert.equal(report.mode, 'REAL');
  assert.equal(report.completedOrders, 0);
  assert.ok(report.recommendations.length >= 1);
});

test('dispatchEngine: respeta matriz de seguridad (Gas exclusivo, Limpieza aislada, Agua+Pan consolidable)', () => {
  assert.equal(dispatch.areCategoriesCompatibleOnSameVehicle('GAS', 'WATER'), false);
  assert.equal(dispatch.areCategoriesCompatibleOnSameVehicle('GAS', 'CLEANING'), false);
  assert.equal(dispatch.areCategoriesCompatibleOnSameVehicle('CLEANING', 'WATER', false), false);
  assert.equal(dispatch.areCategoriesCompatibleOnSameVehicle('CLEANING', 'WATER', true), true);
  assert.equal(dispatch.areCategoriesCompatibleOnSameVehicle('WATER', 'BAKERY', false), true);

  const water = INITIAL_PRODUCTS.find((p) => p.category === 'WATER');
  const gas = INITIAL_PRODUCTS.find((p) => p.category === 'GAS');
  const bakery = INITIAL_PRODUCTS.find((p) => p.category === 'BAKERY');

  // Agua + Panadería deben consolidarse en 1 solo vehículo cuando existe unidad compatible con capacidad
  const consolidated = dispatch.planCartDispatch({
    cartItems: [
      { product: water, quantity: 2, subtotal: water.price * 2 },
      { product: bakery, quantity: 1, subtotal: bakery.price },
    ],
    drivers: REGISTERED_ACCOUNTS,
    allOrders: [],
    catalog: INITIAL_PRODUCTS,
  });
  assert.equal(consolidated.length, 1);
  assert.equal(consolidated[0].isUnassigned, false);

  // Agua + Gas GLP SIEMPRE se separan en 2 unidades por normativa Osinergmin
  const splitGas = dispatch.planCartDispatch({
    cartItems: [
      { product: water, quantity: 1, subtotal: water.price },
      { product: gas, quantity: 1, subtotal: gas.price },
    ],
    drivers: REGISTERED_ACCOUNTS,
    allOrders: [],
    catalog: INITIAL_PRODUCTS,
  });
  assert.equal(splitGas.length, 2);
});

test('dispatchEngine: bloquea exceso de peso, mantenimiento y excluye DELIVERED del peso a bordo', () => {
  const waterDriver = { ...REGISTERED_ACCOUNTS[0], maxWeightKg: 100 };
  const overCapacity = dispatch.evaluateDriverForOrder({
    driver: waterDriver,
    orderCategories: ['WATER'],
    orderWeightKg: 150,
    allOrders: [],
    catalog: INITIAL_PRODUCTS,
  });
  assert.equal(overCapacity.eligible, false);

  const maintDriver = { ...REGISTERED_ACCOUNTS[0], availabilityStatus: 'MAINTENANCE' };
  const maintCheck = dispatch.evaluateDriverForOrder({
    driver: maintDriver,
    orderCategories: ['WATER'],
    orderWeightKg: 20,
    allOrders: [],
    catalog: INITIAL_PRODUCTS,
  });
  assert.equal(maintCheck.eligible, false);

  // Peso activo a bordo solo suma PENDING e IN_TRANSIT, nunca DELIVERED ni CANCELLED
  const payload = dispatch.calculateActiveTruckPayloadKg(
    [
      {
        id: 'o1',
        status: 'DELIVERED',
        items: [{ id: 'i1', name: 'Bidón de Agua Purificada 20L', quantity: 10, unitPrice: 16 }],
      },
      {
        id: 'o2',
        status: 'IN_TRANSIT',
        items: [{ id: 'i2', name: 'Bidón de Agua Purificada 20L', quantity: 2, unitPrice: 16 }],
      },
    ],
    INITIAL_PRODUCTS
  );
  assert.equal(payload, 41);
});

test('osrmRoutingService: parsea rutas reales OSRM y convierte [lng,lat] a [lat,lng] para Leaflet', () => {
  const parsed = osrm.parseOsrmRouteResponse({
    code: 'Ok',
    routes: [
      {
        distance: 2450,
        duration: 420,
        geometry: {
          coordinates: [
            [-70.2519, -18.0139],
            [-70.248, -18.011],
          ],
        },
      },
    ],
  });
  assert.ok(parsed);
  assert.equal(parsed.source, 'OSRM');
  assert.equal(parsed.distanceLabel, '2.5 km');
  assert.equal(parsed.durationMin, 7);
  assert.deepEqual(parsed.coordinates[0], [-18.0139, -70.2519]);
  assert.equal(osrm.parseOsrmRouteResponse({ code: 'NoRoute', routes: [] }), null);
});

test('weatherApiService: interpreta códigos WMO de Open-Meteo y genera recomendaciones operativas', () => {
  assert.equal(weather.mapWmoWeatherCode(0).label, 'Despejado');
  assert.equal(weather.mapWmoWeatherCode(61).label, 'Lluvia');
  assert.match(weather.getDriverWeatherAdvisory(30, 0, 10), /agua/i);
  assert.match(weather.getDriverWeatherAdvisory(19, 63, 12), /húmeda/i);
});

process.on('exit', () => {
  fs.rmSync(outDir, { recursive: true, force: true });
});
