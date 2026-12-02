/** Tenancy: schools (the tenants), their branches, settings and staff roster. */
import { Module } from '@nestjs/common';
import { SchoolDirectory } from './api.js';
import { SchoolRepository } from './internal/school-repository.js';
import { JpaSchoolDirectory } from './internal/school-directory.js';
import { SchoolApplications } from './internal/school-applications.js';
import { SchoolOwnerService } from './internal/school-owner.service.js';
import { SchoolOwnerController } from './internal/school-owner.controller.js';

@Module({
  providers: [SchoolRepository, SchoolApplications, SchoolOwnerService, { provide: SchoolDirectory, useClass: JpaSchoolDirectory }],
  controllers: [SchoolOwnerController],
  exports: [SchoolDirectory],
})
export class TenancyModule {}
