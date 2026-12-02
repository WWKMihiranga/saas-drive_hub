/**
 * Learners: student profiles (one across schools), guardians, NIC protection, consent per school
 * and privacy requests (data export, account deletion).
 */
import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { Learners } from './api.js';
import { NicProtector } from './internal/nic-protector.js';
import { ConsentStore, DataRequests } from './internal/stores.js';
import { JpaLearners } from './internal/learners.service.js';
import { PrivacyController, PrivacyService, ProfileController } from './internal/privacy.js';

@Module({
  imports: [IdentityModule, NotificationsModule],
  providers: [NicProtector, ConsentStore, DataRequests, JpaLearners, PrivacyService, { provide: Learners, useExisting: JpaLearners }],
  controllers: [PrivacyController, ProfileController],
  exports: [Learners],
})
export class LearnersModule {}
