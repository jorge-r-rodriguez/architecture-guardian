import { createOrder, type Order } from '@fixture/orders-domain';

export function placeOrder(id: string): Order {
  return createOrder(id);
}
