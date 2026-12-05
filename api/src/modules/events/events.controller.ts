import { Controller, type MessageEvent, Sse } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Observable } from 'rxjs';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionUser } from '../../common/types/request-context.js';
import { RealtimeEventsService } from './realtime-events.service.js';

@ApiTags('events')
@Controller('events')
export class EventsController {
  constructor(private readonly realtimeEvents: RealtimeEventsService) {}

  @Sse('stream')
  @ApiOperation({
    summary: 'Server-Sent Events (SSE) stream for real-time cache invalidation',
  })
  @ApiOkResponse({ description: 'text/event-stream realtime change stream' })
  stream(@CurrentUser() user: SessionUser): Observable<MessageEvent> {
    return this.realtimeEvents.createUserStream(user.id);
  }
}
