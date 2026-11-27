import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsUUID,
} from 'class-validator';

/** Reorders every column of a board in one atomic request. */
export class ReorderColumnsDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  boardId!: string;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'All column ids of the board, in their new order',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  columnIds!: string[];
}
