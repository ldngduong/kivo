import { ApiProperty } from '@nestjs/swagger';

/** Public bootstrap payload: tells the SPA whether to show the install screen. */
export class SetupStatusResponseDto {
  @ApiProperty({
    example: false,
    description:
      'False until the owner account exists; `POST /auth/setup` only works while it is false',
  })
  installed!: boolean;

  @ApiProperty({
    example: false,
    description:
      'True while the server requires an install token (`INSTALL_TOKEN`) to complete setup',
  })
  requiresInstallToken!: boolean;
}
