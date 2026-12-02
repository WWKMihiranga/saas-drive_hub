/** Fleet: training vehicles and their legal documents. */
import { Module } from '@nestjs/common';
import { TenancyModule } from '../tenancy/tenancy.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { Fleet } from './api.js';
import { FleetService, VehicleController, VehicleDocumentAlerts } from './internal/fleet.js';

@Module({
  imports: [TenancyModule, NotificationsModule],
  providers: [FleetService, VehicleDocumentAlerts, { provide: Fleet, useExisting: FleetService }],
  controllers: [VehicleController],
  exports: [Fleet],
})
export class FleetModule {}
