/**
 * Identity: user accounts, sign-in (SMS one-time codes; password for platform admins), access
 * and refresh tokens, and memberships (what a user may act as).
 */
import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { Memberships } from './api.js';
import { IdentityService, OtpService, PasswordEncoder, TokenService } from './internal/services.js';
import { AdminAccountsController, AuthController } from './internal/controllers.js';

@Module({
  imports: [NotificationsModule],
  providers: [PasswordEncoder, OtpService, TokenService, IdentityService, { provide: Memberships, useExisting: IdentityService }],
  controllers: [AuthController, AdminAccountsController],
  exports: [Memberships, PasswordEncoder, IdentityService],
})
export class IdentityModule {}
