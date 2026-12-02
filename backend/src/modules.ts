/** Every feature module. */
import type { DynamicModule, Type } from '@nestjs/common';
import type { AppConfig } from './shared/config/config.js';
import { SystemModule } from './system/system.module.js';
import { PlatformModule } from './platform/platform.module.js';
import { TenancyModule } from './tenancy/tenancy.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { IdentityModule } from './identity/identity.module.js';
import { DevToolsModule } from './devtools/devtools.module.js';
import { LearnersModule } from './learners/learners.module.js';
import { InstructorsModule } from './instructors/instructors.module.js';
import { FleetModule } from './fleet/fleet.module.js';
import { CatalogueModule } from './catalogue/catalogue.module.js';
import { BillingModule, PayHereModule } from './billing/billing.module.js';
import { EnrolmentModule } from './enrolment/enrolment.module.js';
import { SchedulingModule } from './scheduling/scheduling.module.js';
import { ExpensesModule } from './expenses/expenses.module.js';
import { PortalModule } from './portal/portal.module.js';
import { DevDataModule } from './devdata/devdata.module.js';

export function featureModules(config: AppConfig): (Type<unknown> | DynamicModule)[] {
  const modules: (Type<unknown> | DynamicModule)[] = [SystemModule, PlatformModule, TenancyModule, NotificationsModule, IdentityModule, LearnersModule, InstructorsModule, FleetModule, CatalogueModule, BillingModule, EnrolmentModule, SchedulingModule, ExpensesModule, PortalModule];
  if (config.payments.gateway === 'payhere') modules.push(PayHereModule);
  if (config.seed.enabled) modules.push(DevDataModule.forRoot(config));
  if (config.devTools) modules.push(DevToolsModule);
  return modules;
}
