import { ApiProperty } from '@nestjs/swagger';

export class ActiveSessionResponseDto {
  @ApiProperty({ description: 'Opaque session hash identifier' })
  id!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  lastActiveAt!: string;

  @ApiProperty({ nullable: true, example: '127.0.0.1' })
  ip!: string | null;

  @ApiProperty({ nullable: true, example: 'Mozilla/5.0 ...' })
  userAgent!: string | null;

  @ApiProperty({ example: true })
  isCurrent!: boolean;
}

export class RevokeOtherSessionsResponseDto {
  @ApiProperty({ example: 2 })
  revokedCount!: number;
}
