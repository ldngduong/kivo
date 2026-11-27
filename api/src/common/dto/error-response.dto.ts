import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class FieldErrorDto {
  @ApiProperty({ example: 'title' })
  field!: string;

  @ApiProperty({
    example: 'title must be shorter than or equal to 160 characters',
  })
  message!: string;
}

/** The error envelope returned by every failing request. */
export class ErrorResponseDto {
  @ApiProperty({ example: 400 })
  statusCode!: number;

  @ApiProperty({ example: 'VALIDATION_FAILED' })
  code!: string;

  @ApiProperty({ example: 'Request validation failed' })
  message!: string;

  @ApiPropertyOptional({
    type: () => [FieldErrorDto],
    description: 'Field errors for validation failures',
  })
  details?: unknown;

  @ApiProperty({ example: 'f1b0c1a2-7a9d-4f8f-bd3e-4f0f4f5b1f2c' })
  requestId!: string;
}
