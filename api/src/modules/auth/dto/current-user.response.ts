import { ApiProperty } from '@nestjs/swagger';
import type { UserWithWorkspace } from '../../users/users.repository.js';

export class CurrentUserWorkspaceDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'My workspace' })
  name!: string;
}

export class CurrentUserDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'owner@example.com' })
  email!: string;

  @ApiProperty({ example: 'Workspace owner' })
  displayName!: string;

  @ApiProperty({ example: 'Asia/Bangkok' })
  timezone!: string;

  @ApiProperty({ enum: ['vi', 'en'], example: 'vi' })
  preferredLocale!: string;

  @ApiProperty({ type: CurrentUserWorkspaceDto })
  workspace!: CurrentUserWorkspaceDto;

  @ApiProperty({ type: [CurrentUserWorkspaceDto] })
  workspaces!: CurrentUserWorkspaceDto[];

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export function toCurrentUser(user: UserWithWorkspace): CurrentUserDto {
  const primaryWorkspace = user.workspaces?.[0] ?? { id: '', name: '' };
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    timezone: user.timezone,
    preferredLocale: user.preferredLocale ?? 'vi',
    workspace: {
      id: primaryWorkspace.id,
      name: primaryWorkspace.name,
    },
    workspaces: user.workspaces ?? [],
    createdAt: user.createdAt.toISOString(),
  };
}
