import { ApiProperty } from '@nestjs/swagger';

export class TagResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'vue' })
  name!: string;

  @ApiProperty({ nullable: true, example: null })
  color!: string | null;

  @ApiProperty({ example: 4 })
  bookmarkCount!: number;
}
