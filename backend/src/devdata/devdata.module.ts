/** Local demo data (drivehub.seed.enabled=true) and the demo sign-in accounts. */
import { type DynamicModule, Module } from '@nestjs/common';
import type { AppConfig } from '../shared/config/config.js';
import { IdentityModule } from '../identity/identity.module.js';
import { DemoAccounts, DemoAccountsController, DemoSeeder } from './seeder.js';

@Module({})
export class DevDataModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: DevDataModule,
      imports: [IdentityModule],
      providers: [DemoAccounts, DemoSeeder],
      controllers: config.auth.demoAccounts ? [DemoAccountsController] : [],
      exports: [DemoSeeder],
    };
  }
}
