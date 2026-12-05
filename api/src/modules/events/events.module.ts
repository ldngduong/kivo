import { Global, Module } from '@nestjs/common';
import { EventsController } from './events.controller.js';
import { RealtimeEventsService } from './realtime-events.service.js';

@Global()
@Module({
  controllers: [EventsController],
  providers: [RealtimeEventsService],
  exports: [RealtimeEventsService],
})
export class EventsModule {}
