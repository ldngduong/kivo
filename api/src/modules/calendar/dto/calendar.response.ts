import { ApiProperty } from '@nestjs/swagger';

export class CalendarFeedSettingsResponseDto {
  @ApiProperty({ example: true })
  enabled!: boolean;
}

export class CalendarFeedTokenResponseDto {
  @ApiProperty({ example: true })
  enabled!: boolean;

  @ApiProperty({
    description: 'Relative path to the private .ics calendar feed',
    example: '/api/v1/calendar/abc123.ics',
  })
  feedPath!: string;

  @ApiProperty({
    description: 'Full URL to subscribe in Google Calendar / Apple Calendar',
    example: 'https://kivo-api.example.com/api/v1/calendar/abc123.ics',
  })
  feedUrl!: string;
}
