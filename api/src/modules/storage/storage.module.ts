import { Module } from '@nestjs/common';
import { StorageService } from './storage.service.js';
import { StorageGcService } from './storage-gc.service.js';
import { StorageController } from './storage.controller.js';
import { AttachmentsService } from './attachments.service.js';
import { AttachmentsController } from './attachments.controller.js';
import { SettingsModule } from '../settings/settings.module.js';

@Module({
  imports: [SettingsModule],
  controllers: [StorageController, AttachmentsController],
  providers: [StorageService, StorageGcService, AttachmentsService],
  exports: [StorageService, StorageGcService, AttachmentsService],
})
export class StorageModule {}
