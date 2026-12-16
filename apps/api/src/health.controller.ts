import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import type { Pool } from 'pg';
import { POOL } from './db';

@Controller('health')
export class HealthController {
  constructor(@Inject(POOL) private readonly pool: Pool) {}

  /** 200 when the database answers; 503 otherwise (for a load balancer / compose healthcheck). */
  @Get()
  async health() {
    try {
      await this.pool.query('SELECT 1');
      return { ok: true };
    } catch {
      throw new ServiceUnavailableException('Database not reachable.');
    }
  }
}
