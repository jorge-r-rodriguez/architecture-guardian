import { type Storage, storage } from '@infra/storage.js';
export type { Storage } from '../infrastructure/storage.js';

export const dependency: Storage = storage;
