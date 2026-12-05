import { Module } from '@nestjs/common';
import { BookmarksModule } from '../bookmarks/bookmarks.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { DataPortabilityController } from './data-portability.controller.js';
import { DataPortabilityService } from './data-portability.service.js';

@Module({
  imports: [BookmarksModule, SettingsModule, StorageModule],
  controllers: [DataPortabilityController],
  providers: [DataPortabilityService],
  exports: [DataPortabilityService],
})
export class DataPortabilityModule {}
