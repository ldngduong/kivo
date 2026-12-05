import { ApiProperty } from '@nestjs/swagger';

export class ImportBookmarksResponseDto {
  @ApiProperty({ example: 42 })
  imported!: number;

  @ApiProperty({ example: 3 })
  skippedDuplicates!: number;

  @ApiProperty({ example: 4 })
  collectionsCreated!: number;

  @ApiProperty({ example: 0 })
  invalidRows!: number;
}

export class BackupSettingsResponseDto {
  @ApiProperty({ example: false })
  enabled!: boolean;

  @ApiProperty({ example: 30 })
  keepLast!: number;

  @ApiProperty({ format: 'date-time', nullable: true })
  lastBackupAt!: string | null;

  @ApiProperty({ nullable: true })
  lastBackupKey!: string | null;

  @ApiProperty({ nullable: true })
  lastBackupError!: string | null;
}

export class RunBackupResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiProperty({
    example: 'backups/user-id/kivo-backup-2026-12-05T03-00-00Z.enc.json',
  })
  key!: string;

  @ApiProperty({ example: 48210 })
  sizeBytes!: number;

  @ApiProperty({ format: 'date-time' })
  backedUpAt!: string;
}
