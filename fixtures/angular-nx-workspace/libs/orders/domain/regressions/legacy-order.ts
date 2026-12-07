import type { StorageRecord } from '@fixture/orders-infrastructure/regression';

export type LegacyOrder = { id: StorageRecord['orderId'] };
