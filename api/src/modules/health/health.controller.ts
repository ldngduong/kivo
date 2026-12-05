import { Controller, Get } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import {
  HealthCheck,
  HealthCheckService,
  PrismaHealthIndicator,
} from '@nestjs/terminus';
import { Public } from '../../common/decorators/public.decorator.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { RedisHealthIndicator } from './redis.health-indicator.js';

interface LivenessResponse {
  status: 'ok';
  uptimeSeconds: number;
}

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly prismaHealth: PrismaHealthIndicator,
    private readonly prisma: PrismaService,
    private readonly redisHealth: RedisHealthIndicator,
  ) {}

  @Public()
  @SkipThrottle()
  @Get('live')
  @ApiOperation({ summary: 'Liveness: the process is running' })
  @ApiOkResponse({
    schema: {
      example: { status: 'ok', uptimeSeconds: 1234.5 },
    },
  })
  live(): LivenessResponse {
    return { status: 'ok', uptimeSeconds: Number(process.uptime().toFixed(1)) };
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('ready')
  @HealthCheck()
  @ApiOperation({
    summary: 'Readiness: database and Redis are reachable',
  })
  @ApiOkResponse({ description: 'All dependencies are up' })
  @ApiServiceUnavailableResponse({
    description: 'At least one dependency is down',
  })
  ready() {
    return this.health.check([
      () => this.prismaHealth.pingCheck('database', this.prisma),
      () => this.redisHealth.check(),
    ]);
  }
}
