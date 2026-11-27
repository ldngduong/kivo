import { ApiProperty } from '@nestjs/swagger';
import type { Label } from '../../../generated/prisma/client.js';

export class LabelResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Deep work' })
  name!: string;

  @ApiProperty({ example: '#4f46e5' })
  color!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export function toLabelResponse(label: Label): LabelResponseDto {
  return {
    id: label.id,
    name: label.name,
    color: label.color,
    createdAt: label.createdAt.toISOString(),
  };
}

/** Labels embedded in task responses. */
export class TaskLabelDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Deep work' })
  name!: string;

  @ApiProperty({ example: '#4f46e5' })
  color!: string;
}
