import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { ChecklistItem } from '../../../generated/prisma/client.js';

export class ChecklistItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Draft the outline' })
  text!: string;

  @ApiPropertyOptional({
    nullable: true,
    example: 'https://r2.example.com/item.png',
  })
  imageUrl!: string | null;

  @ApiProperty({ example: false })
  completed!: boolean;

  @ApiProperty({ example: 0 })
  position!: number;
}

export function toChecklistItemResponse(
  item: ChecklistItem,
): ChecklistItemResponseDto {
  return {
    id: item.id,
    text: item.text,
    imageUrl: item.imageUrl ?? null,
    completed: item.completed,
    position: item.position,
  };
}
