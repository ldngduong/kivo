/** Defaults applied when the owner's workspace is provisioned. */
export const DEFAULT_WORKSPACE_NAME = 'My workspace';
export const DEFAULT_BOARD_NAME = 'My board';
export const DEFAULT_COLUMN_NAMES = ['To do', 'In progress', 'Done'] as const;

export function isDefaultDoneColumnName(name: string): boolean {
  const normalized = name.trim().toLowerCase();
  return normalized === 'done' || normalized === 'hoàn thành';
}
