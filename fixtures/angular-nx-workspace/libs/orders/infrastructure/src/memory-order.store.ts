import { of, type Observable } from 'rxjs';
import type { Order } from '@fixture/orders-domain';

export class MemoryOrderStore {
  save(order: Order): Observable<Order> {
    return of(order);
  }
}
