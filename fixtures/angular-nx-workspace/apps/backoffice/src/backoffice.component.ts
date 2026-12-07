import { Component } from '@angular/core';
import { MemoryOrderStore } from '@fixture/orders-infrastructure';
import { StatusBadgeComponent } from '@fixture/shared-ui';

@Component({
  selector: 'fixture-backoffice',
  standalone: true,
  imports: [StatusBadgeComponent],
  template: '<fixture-status-badge />',
})
export class BackofficeComponent {
  readonly store = new MemoryOrderStore();
}
