/** Catalogue: training packages, reviews, towns and the public marketplace. */
import { Module } from '@nestjs/common';
import { TenancyModule } from '../tenancy/tenancy.module.js';
import { InstructorsModule } from '../instructors/instructors.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { PackageDirectory, Reviews } from './api.js';
import { JpaPackageDirectory, JpaReviews, MarketplaceService, PackageService } from './internal/services.js';
import { PackageController, PublicMarketplaceController } from './internal/controllers.js';

@Module({
  imports: [TenancyModule, InstructorsModule, PlatformModule],
  providers: [MarketplaceService, PackageService, { provide: PackageDirectory, useClass: JpaPackageDirectory }, { provide: Reviews, useClass: JpaReviews }],
  controllers: [PublicMarketplaceController, PackageController],
  exports: [PackageDirectory, Reviews],
})
export class CatalogueModule {}
