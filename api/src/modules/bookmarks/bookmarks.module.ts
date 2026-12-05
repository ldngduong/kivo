import { Module } from '@nestjs/common';
import { QueueModule } from '../../infrastructure/queue/queue.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { MetadataQueue } from '../../jobs/metadata.queue.js';
import { BookmarksController } from './bookmarks.controller.js';
import { CollectionsController } from './collections.controller.js';
import { TagsController } from './tags.controller.js';
import { BookmarksRepository } from './bookmarks.repository.js';
import { BookmarksService } from './bookmarks.service.js';
import { BookmarkMetadataFetcher } from './metadata/metadata-fetcher.service.js';
import { MetadataProcessor } from './processors/metadata.processor.js';

@Module({
  imports: [QueueModule, SettingsModule],
  controllers: [BookmarksController, CollectionsController, TagsController],
  providers: [
    BookmarksService,
    BookmarksRepository,
    MetadataQueue,
    BookmarkMetadataFetcher,
    MetadataProcessor,
  ],
  exports: [BookmarksService, BookmarksRepository],
})
export class BookmarksModule {}
