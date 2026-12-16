import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule, type AppOptions } from './app.module';

/** The Nest app under `/api` (Express JSON body parser, 100 kB default limit); used by main.ts and the tests. */
export async function createApp(
  options: AppOptions & { readonly corsOrigins?: readonly string[]; readonly logs?: boolean }
): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(options), {
    logger: options.logs === false ? false : ['error', 'warn', 'log']
  });
  app.setGlobalPrefix('api');
  app.disable('x-powered-by');
  if (options.corsOrigins && options.corsOrigins.length > 0)
    app.enableCors({ origin: [...options.corsOrigins], methods: ['GET', 'POST', 'PUT'] });
  return app;
}
