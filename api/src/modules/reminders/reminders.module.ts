import { Module } from '@nestjs/common';
import { QueueModule } from '../../infrastructure/queue/queue.module.js';
import { RemindersQueue } from '../../jobs/reminders.queue.js';
import { BookmarksModule } from '../bookmarks/bookmarks.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { TasksModule } from '../tasks/tasks.module.js';
import { RemindersController } from './reminders.controller.js';
import { RemindersRepository } from './reminders.repository.js';
import { RemindersService } from './reminders.service.js';
import { RemindersScheduler } from './reminders.scheduler.js';
import { ReminderProcessor } from './processors/reminder.processor.js';

@Module({
  imports: [QueueModule, TasksModule, BookmarksModule, NotificationsModule],
  controllers: [RemindersController],
  providers: [
    RemindersService,
    RemindersRepository,
    RemindersQueue,
    ReminderProcessor,
    RemindersScheduler,
  ],
  exports: [RemindersService],
})
export class RemindersModule {}
