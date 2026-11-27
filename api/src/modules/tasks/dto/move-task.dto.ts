import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Min } from 'class-validator';

/** Drag-and-drop result: the task's new column and target position or neighbor anchor. */
export class MoveTaskDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  columnId!: string;

  @ApiProperty({
    minimum: 0,
    description: 'Target index inside the active column; clamped to its length',
    example: 0,
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  index!: number;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Optional neighbor task placed immediately before this task',
  })
  @IsOptional()
  @IsUUID('4')
  afterTaskId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Optional neighbor task placed immediately after this task',
  })
  @IsOptional()
  @IsUUID('4')
  beforeTaskId?: string;
}
