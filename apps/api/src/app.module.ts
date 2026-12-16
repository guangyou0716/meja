import { type DynamicModule, Module } from '@nestjs/common';
import { demoShop, validateShop, type Shop } from '@meja/domain';
import type { Pool } from 'pg';
import { POOL } from './db';
import { HealthController } from './health.controller';
import { OrdersController } from './orders.controller';
import { Store } from './store';
import { CLOCK, NEW_ID, randomId, SHOP, systemClock, type Clock, type NewId } from './tokens';

export interface AppOptions {
  readonly pool: Pool;
  /** Defaults to the synthetic demo shop. */
  readonly shop?: Shop;
  readonly clock?: Clock;
  readonly newId?: NewId;
}

@Module({})
export class AppModule {
  static forRoot(options: AppOptions): DynamicModule {
    const shop = validateShop(options.shop ?? demoShop());
    if (!shop.ok) throw new Error(`The shop data is not valid: ${shop.error.message}`);
    return {
      module: AppModule,
      controllers: [HealthController, OrdersController],
      providers: [
        { provide: POOL, useValue: options.pool },
        { provide: SHOP, useValue: shop.value },
        { provide: CLOCK, useValue: options.clock ?? systemClock },
        { provide: NEW_ID, useValue: options.newId ?? randomId },
        Store
      ]
    };
  }
}
