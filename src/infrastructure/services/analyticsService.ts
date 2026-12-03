import { AnalyticsEvent, AnalyticsEventType, SimulationDataset } from '../../domain/models/Analytics';
import { getDatabase, initDatabase } from '../database/sqliteClient';

const SIM_STORE_KEY = 'demo_100_clients_v1';

interface AnalyticsEventRow {
  id: string;
  sessionId: string;
  userId: string | null;
  eventType: string;
  screen: string | null;
  category: string | null;
  productName: string | null;
  searchQuery: string | null;
  amount: number | null;
  durationSec: number | null;
  paymentMethod: string | null;
  reason: string | null;
  zeroResults: number | null;
  district: string | null;
  createdAt: string;
}

class AnalyticsService {
  private currentSessionId: string = `sess-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  private sessionStartedAt: number = Date.now();
  private lastScreen: string = 'Inicio';
  private memoryEvents: AnalyticsEvent[] = [];
  private memorySim: SimulationDataset | null = null;
  private isDbReady = false;

  private async ensureDb(): Promise<void> {
    if (this.isDbReady) return;
    await initDatabase();
    this.isDbReady = true;
  }

  public startNewSession(userId?: string, screen: string = 'Catálogo', district?: string): string {
    this.currentSessionId = `sess-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    this.sessionStartedAt = Date.now();
    this.lastScreen = screen;
    void this.trackEvent({
      userId,
      eventType: 'app_open',
      screen,
      district,
    });
    return this.currentSessionId;
  }

  public getSessionId(): string {
    return this.currentSessionId;
  }

  public getSessionDurationSec(): number {
    return Math.max(1, Math.round((Date.now() - this.sessionStartedAt) / 1000));
  }

  public setCurrentScreen(screen: string, userId?: string): void {
    this.lastScreen = screen;
    void this.trackEvent({
      userId,
      eventType: 'screen_view',
      screen,
    });
  }

  public async endCurrentSession(userId?: string, district?: string): Promise<void> {
    const durationSec = this.getSessionDurationSec();
    await this.trackEvent({
      userId,
      eventType: 'session_end',
      screen: this.lastScreen,
      durationSec,
      district,
    });
  }

  public async trackEvent(input: {
    userId?: string;
    eventType: AnalyticsEventType;
    screen?: string;
    category?: string;
    productName?: string;
    searchQuery?: string;
    amount?: number;
    durationSec?: number;
    paymentMethod?: string;
    reason?: string;
    zeroResults?: boolean;
    district?: string;
  }): Promise<void> {
    const event: AnalyticsEvent = {
      id: `ev-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
      sessionId: this.currentSessionId,
      userId: input.userId,
      eventType: input.eventType,
      screen: input.screen || this.lastScreen,
      category: input.category,
      productName: input.productName,
      searchQuery: input.searchQuery,
      amount: input.amount,
      durationSec: input.durationSec,
      paymentMethod: input.paymentMethod,
      reason: input.reason,
      zeroResults: input.zeroResults,
      district: input.district,
      createdAt: new Date().toISOString(),
    };

    try {
      await this.ensureDb();
      const db = await getDatabase();
      if (!db) {
        this.memoryEvents.push(event);
        if (this.memoryEvents.length > 2500) {
          this.memoryEvents = this.memoryEvents.slice(-2500);
        }
        return;
      }

      await db.runAsync(
        `INSERT OR REPLACE INTO analytics_events (
          id, sessionId, userId, eventType, screen, category, productName,
          searchQuery, amount, durationSec, paymentMethod, reason, zeroResults, district, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          event.id,
          event.sessionId,
          event.userId || null,
          event.eventType,
          event.screen || null,
          event.category || null,
          event.productName || null,
          event.searchQuery || null,
          event.amount ?? null,
          event.durationSec ?? null,
          event.paymentMethod || null,
          event.reason || null,
          event.zeroResults ? 1 : 0,
          event.district || null,
          event.createdAt,
        ]
      );
    } catch (err) {
      // Telemetría nunca debe interrumpir el flujo del usuario
      console.warn('analyticsService.trackEvent:', err);
    }
  }

  public async getRealEvents(limit: number = 3000): Promise<AnalyticsEvent[]> {
    try {
      await this.ensureDb();
      const db = await getDatabase();
      if (!db) return [...this.memoryEvents];

      const rows = await db.getAllAsync<AnalyticsEventRow>(
        'SELECT * FROM analytics_events ORDER BY createdAt DESC LIMIT ?',
        [limit]
      );

      return rows.map((r) => ({
        id: r.id,
        sessionId: r.sessionId,
        userId: r.userId || undefined,
        eventType: r.eventType as AnalyticsEventType,
        screen: r.screen || undefined,
        category: r.category || undefined,
        productName: r.productName || undefined,
        searchQuery: r.searchQuery || undefined,
        amount: r.amount ?? undefined,
        durationSec: r.durationSec ?? undefined,
        paymentMethod: r.paymentMethod || undefined,
        reason: r.reason || undefined,
        zeroResults: Boolean(r.zeroResults),
        district: r.district || undefined,
        createdAt: r.createdAt,
      }));
    } catch {
      return [...this.memoryEvents];
    }
  }

  public async clearRealEvents(): Promise<void> {
    this.memoryEvents = [];
    try {
      await this.ensureDb();
      const db = await getDatabase();
      if (db) {
        await db.runAsync('DELETE FROM analytics_events');
      }
    } catch (err) {
      console.warn('analyticsService.clearRealEvents:', err);
    }
  }

  public async saveSimulationDataset(dataset: SimulationDataset): Promise<void> {
    this.memorySim = dataset;
    try {
      await this.ensureDb();
      const db = await getDatabase();
      if (!db) return;

      await db.runAsync(
        `INSERT OR REPLACE INTO analytics_sim_store (key, payload, updatedAt)
         VALUES (?, ?, ?)`,
        [SIM_STORE_KEY, JSON.stringify(dataset), dataset.generatedAt]
      );
    } catch (err) {
      console.warn('analyticsService.saveSimulationDataset:', err);
    }
  }

  public async loadSimulationDataset(): Promise<SimulationDataset | null> {
    if (this.memorySim) return this.memorySim;
    try {
      await this.ensureDb();
      const db = await getDatabase();
      if (!db) return null;

      const row = await db.getFirstAsync<{ payload: string }>(
        'SELECT payload FROM analytics_sim_store WHERE key = ?',
        [SIM_STORE_KEY]
      );
      if (!row?.payload) return null;

      const parsed = JSON.parse(row.payload) as SimulationDataset;
      this.memorySim = parsed;
      return parsed;
    } catch {
      return null;
    }
  }

  public async clearSimulationDataset(): Promise<void> {
    this.memorySim = null;
    try {
      await this.ensureDb();
      const db = await getDatabase();
      if (db) {
        await db.runAsync('DELETE FROM analytics_sim_store WHERE key = ?', [SIM_STORE_KEY]);
      }
    } catch (err) {
      console.warn('analyticsService.clearSimulationDataset:', err);
    }
  }
}

export const analyticsService = new AnalyticsService();
