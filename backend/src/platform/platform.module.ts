/** Platform administration: subscription plans, the licence rule library and sales leads. */
import { Module } from '@nestjs/common';
import { Leads, LicenceRules, PlanDirectory } from './api.js';
import { JdbcLicenceRules, JpaLeads, JpaPlanDirectory } from './internal/directories.js';
import { PlatformAdminService } from './internal/platform-admin.service.js';
import { PlatformAdminController, PublicLeadController } from './internal/controllers.js';

@Module({
  providers: [
    { provide: PlanDirectory, useClass: JpaPlanDirectory },
    { provide: Leads, useClass: JpaLeads },
    { provide: LicenceRules, useClass: JdbcLicenceRules },
    PlatformAdminService,
  ],
  controllers: [PlatformAdminController, PublicLeadController],
  exports: [PlanDirectory, Leads, LicenceRules],
})
export class PlatformModule {}
