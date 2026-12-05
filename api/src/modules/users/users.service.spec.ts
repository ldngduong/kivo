import { describe, expect, it } from 'vitest';
import { toSessionUser } from './users.service.js';
import type { UserWithWorkspace } from './users.repository.js';

const baseUser: UserWithWorkspace = {
  id: 'user-1',
  email: 'owner@example.com',
  passwordHash: null,
  displayName: 'Owner',
  timezone: 'UTC',
  preferredLocale: 'vi',
  calendarFeedTokenHash: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  workspaces: [
    { id: 'ws-1', name: 'Primary' },
    { id: 'ws-2', name: 'Secondary' },
  ],
};

describe('toSessionUser', () => {
  it('uses the primary workspace when no workspace header is supplied', () => {
    expect(toSessionUser(baseUser).workspaceId).toBe('ws-1');
  });

  it('switches to the requested owned workspace', () => {
    expect(toSessionUser(baseUser, 'ws-2').workspaceId).toBe('ws-2');
  });

  it('throws 404 when an explicit workspace id is unknown or unowned', () => {
    expect(() => toSessionUser(baseUser, 'ws-missing')).toThrow(
      /Workspace not found/i,
    );
  });
});
