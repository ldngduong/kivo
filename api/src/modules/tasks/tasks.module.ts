import { Module } from '@nestjs/common';
import { BookmarksModule } from '../bookmarks/bookmarks.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { QueueModule } from '../../infrastructure/queue/queue.module.js';
import { RemindersQueue } from '../../jobs/reminders.queue.js';
import { TasksController } from './tasks.controller.js';
import { ChecklistController } from './checklist.controller.js';
import { LabelsController } from './labels.controller.js';
import { TasksRepository } from './tasks.repository.js';
import { TasksService } from './tasks.service.js';
import { LabelsRepository } from './labels.repository.js';
import { LabelsService } from './labels.service.js';

@Module({
  imports: [BookmarksModule, StorageModule, QueueModule],
  controllers: [TasksController, ChecklistController, LabelsController],
  providers: [
    TasksService,
    TasksRepository,
    LabelsService,
    LabelsRepository,
    RemindersQueue,
  ],
  exports: [TasksService, TasksRepository],
})
export class TasksModule {}
