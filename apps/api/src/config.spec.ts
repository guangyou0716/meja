import { describe, expect, it } from 'vitest';
import { readConfig } from './config';

describe('readConfig', () => {
  const db = 'postgres://meja@localhost:5432/meja';

  it('reads the database URL, port and allowed origins', () => {
    expect(
      readConfig({
        DATABASE_URL: db,
        PORT: '8080',
        MEJA_CORS_ORIGINS: 'http://localhost:4200, https://meja-demo.example.dev'
      })
    ).toEqual({
      databaseUrl: db,
      port: 8080,
      corsOrigins: ['http://localhost:4200', 'https://meja-demo.example.dev']
    });
    expect(readConfig({ DATABASE_URL: db })).toEqual({
      databaseUrl: db,
      port: 3000,
      corsOrigins: []
    });
  });

  it('refuses a missing database URL, a bad port or a bad origin', () => {
    expect(() => readConfig({})).toThrow(/DATABASE_URL/);
    expect(() => readConfig({ DATABASE_URL: db, PORT: '0' })).toThrow(/PORT/);
    expect(() => readConfig({ DATABASE_URL: db, PORT: 'abc' })).toThrow(/PORT/);
    expect(() => readConfig({ DATABASE_URL: db, MEJA_CORS_ORIGINS: '*' })).toThrow(/origin/);
    expect(() => readConfig({ DATABASE_URL: db, MEJA_CORS_ORIGINS: 'http://a.dev/path' })).toThrow(
      /origin/
    );
  });
});
