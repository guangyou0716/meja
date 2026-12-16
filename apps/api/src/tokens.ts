import { randomUUID } from 'node:crypto';

/** The base shop (stalls, menu, tables). Sold-out marks live in the database. */
export const SHOP = Symbol('SHOP');
/** Current time as an ISO 8601 instant (the domain never reads the clock itself). */
export const CLOCK = Symbol('CLOCK');
/** New order ids. */
export const NEW_ID = Symbol('NEW_ID');

export type Clock = () => string;
export type NewId = () => string;

export const systemClock: Clock = () => new Date().toISOString();
export const randomId: NewId = () => randomUUID();
