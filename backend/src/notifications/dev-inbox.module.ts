/** The dev SMS inbox (drivehub.dev-tools=true only; DevToolsModule imports it). */
import { Module } from '@nestjs/common';
import { DevInboxController } from './internal/controllers.js';

@Module({ controllers: [DevInboxController] })
export class DevInboxModule {}
