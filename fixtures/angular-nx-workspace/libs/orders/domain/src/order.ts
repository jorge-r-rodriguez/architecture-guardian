export type Order = Readonly<{ id: string }>;

export function createOrder(id: string): Order {
  return { id };
}
