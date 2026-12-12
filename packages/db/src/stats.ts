import type { Sport } from '@tracking/core';
import type { SqlDriver } from './driver';

export interface Totals {
  activities: number;
  distance: number;
  movingTime: number;
  elapsed: number;
  gain: number;
}

export interface PeriodTotals extends Totals {
  /** "2026-05" for months, "2026" for years. */
  period: string;
}

export interface PersonalRecords {
  longestDistance: { activityId: string; value: number } | null;
  mostClimbing: { activityId: string; value: number } | null;
  longestDuration: { activityId: string; value: number } | null;
  fastestAverage: { activityId: string; value: number } | null;
}

const TOTALS = `COUNT(*) AS activities, COALESCE(SUM(distance_m), 0) AS distance,
  COALESCE(SUM(moving_ms), 0) AS movingTime, COALESCE(SUM(elapsed_ms), 0) AS elapsed, COALESCE(SUM(gain_m), 0) AS gain`;

/** All statistics are computed on the fly from locally stored activities. */
export class StatsRepository {
  constructor(private readonly db: SqlDriver) {}

  async totals(sport?: Sport): Promise<Totals> {
    const row = await this.db.get<Totals>(
      `SELECT ${TOTALS} FROM activity WHERE status = 'finished' ${sport ? 'AND sport = ?' : ''}`,
      sport ? [sport] : [],
    );
    return row ?? { activities: 0, distance: 0, movingTime: 0, elapsed: 0, gain: 0 };
  }

  async bySport(): Promise<Array<Totals & { sport: Sport }>> {
    return this.db.all(`SELECT sport, ${TOTALS} FROM activity WHERE status = 'finished' GROUP BY sport ORDER BY distance DESC`);
  }

  /**
   * Totals per month or year in the device's local time.
   * @param utcOffsetMinutes local offset from UTC, for example 330 for India.
   */
  async byPeriod(kind: 'month' | 'year', utcOffsetMinutes: number, sport?: Sport): Promise<PeriodTotals[]> {
    const fmt = kind === 'month' ? '%Y-%m' : '%Y';
    return this.db.all(
      `SELECT strftime('${fmt}', (started_at / 1000) + ? * 60, 'unixepoch') AS period, ${TOTALS}
       FROM activity WHERE status = 'finished' ${sport ? 'AND sport = ?' : ''}
       GROUP BY period ORDER BY period DESC`,
      sport ? [utcOffsetMinutes, sport] : [utcOffsetMinutes],
    );
  }

  async records(sport?: Sport): Promise<PersonalRecords> {
    const best = async (column: string) => {
      const row = await this.db.get<{ id: string; value: number }>(
        `SELECT id, ${column} AS value FROM activity WHERE status = 'finished' ${sport ? 'AND sport = ?' : ''}
         AND ${column} > 0 ORDER BY ${column} DESC LIMIT 1`,
        sport ? [sport] : [],
      );
      return row ? { activityId: row.id, value: row.value } : null;
    };
    return {
      longestDistance: await best('distance_m'),
      mostClimbing: await best('gain_m'),
      longestDuration: await best('moving_ms'),
      fastestAverage: await best('avg_speed'),
    };
  }

  async completedRoutes(): Promise<number> {
    const row = await this.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM saved_route WHERE completed_at IS NOT NULL');
    return row?.n ?? 0;
  }
}
