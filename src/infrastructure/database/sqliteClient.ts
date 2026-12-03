import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';

const DB_NAME = 'gestor_rutas.db';

let dbInstance: SQLite.SQLiteDatabase | null = null;

interface TableColumnInfo {
  name: string;
}

const REQUIRED_MIGRATION_COLUMNS: Array<{ name: string; definition: string }> = [
  { name: 'userId', definition: 'TEXT' },
  { name: 'customerId', definition: 'TEXT' },
  { name: 'addressReference', definition: 'TEXT' },
  { name: 'synced', definition: 'INTEGER NOT NULL DEFAULT 0' },
  { name: 'syncStatus', definition: "TEXT NOT NULL DEFAULT 'PENDING'" },
  { name: 'evidenceUri', definition: 'TEXT' },
  { name: 'evidenceUrl', definition: 'TEXT' },
  { name: 'updatedAt', definition: 'TEXT' },
  { name: 'lastSyncError', definition: 'TEXT' },
  { name: 'rating', definition: 'INTEGER' },
];

export const getDatabase = async (): Promise<SQLite.SQLiteDatabase | null> => {
  if (Platform.OS === 'web') {
    return null;
  }
  if (!dbInstance) {
    dbInstance = await SQLite.openDatabaseAsync(DB_NAME);
  }
  return dbInstance;
};

export const initDatabase = async (): Promise<void> => {
  const db = await getDatabase();
  if (!db) return;

  await db.execAsync('PRAGMA journal_mode = WAL;');

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY NOT NULL,
      clienteNombre TEXT NOT NULL,
      producto TEXT NOT NULL,
      cantidad INTEGER NOT NULL,
      precio REAL NOT NULL,
      estado TEXT NOT NULL,
      fechaRegistro TEXT NOT NULL,
      userId TEXT,
      customerId TEXT,
      orderCode TEXT,
      customerPhone TEXT,
      deliveryAddress TEXT,
      district TEXT,
      addressReference TEXT,
      category TEXT,
      priority TEXT,
      paymentMethod TEXT,
      paymentStatus TEXT,
      latitude REAL,
      longitude REAL,
      itemsJson TEXT,
      notes TEXT,
      scheduledTime TEXT,
      driverAssigned TEXT,
      amountPaid REAL,
      changeDue REAL,
      returnedContainers INTEGER,
      deliveredContainers INTEGER,
      deliveryNotes TEXT,
      deliveredAt TEXT,
      synced INTEGER NOT NULL DEFAULT 0,
      syncStatus TEXT NOT NULL DEFAULT 'PENDING',
      evidenceUri TEXT,
      evidenceUrl TEXT,
      updatedAt TEXT,
      lastSyncError TEXT,
      rating INTEGER
    );
  `);

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS pending_deletions (
      id TEXT PRIMARY KEY NOT NULL,
      deletedAt TEXT NOT NULL
    );
  `);

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS analytics_events (
      id TEXT PRIMARY KEY NOT NULL,
      sessionId TEXT NOT NULL,
      userId TEXT,
      eventType TEXT NOT NULL,
      screen TEXT,
      category TEXT,
      productName TEXT,
      searchQuery TEXT,
      amount REAL,
      durationSec INTEGER,
      paymentMethod TEXT,
      reason TEXT,
      zeroResults INTEGER DEFAULT 0,
      district TEXT,
      createdAt TEXT NOT NULL
    );
  `);

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS analytics_sim_store (
      key TEXT PRIMARY KEY NOT NULL,
      payload TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );
  `);

  // Migración incremental segura para instalaciones previas de gestor_rutas.db
  const existingColumns = await db.getAllAsync<TableColumnInfo>('PRAGMA table_info(orders);');
  const existingNames = new Set(existingColumns.map((col) => col.name));

  for (const col of REQUIRED_MIGRATION_COLUMNS) {
    if (!existingNames.has(col.name)) {
      await db.execAsync(`ALTER TABLE orders ADD COLUMN ${col.name} ${col.definition};`);
    }
  }
};
