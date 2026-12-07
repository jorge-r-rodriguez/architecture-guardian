import { Component } from '@angular/core';
import { placeOrder } from '@fixture/orders-application';
import { StatusBadgeComponent } from '@fixture/shared-ui';

@Component({
  selector: 'fixture-storefront',
  standalone: true,
  imports: [StatusBadgeComponent],
  template: '<fixture-status-badge /> <p>{{ order.id }}</p>',
})
export class StorefrontComponent {
  readonly order = placeOrder('storefront-1');
}
