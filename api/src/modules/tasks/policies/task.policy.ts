import { badRequest } from '../../../common/errors/app-exception.js';

/**
 * Ownership and consistency rules for tasks. Repositories already scope every
 * query by workspace; this policy covers relationships between workspace
 * entities that a client supplies together (board + column + labels).
 */
export class TaskPolicy {
  static assertColumnBelongsToBoard(
    columnBoardId: string,
    requestedBoardId: string,
  ): void {
    if (columnBoardId !== requestedBoardId) {
      throw badRequest('columnId does not belong to the given board', [
        { field: 'columnId', message: 'column does not belong to boardId' },
      ]);
    }
  }

  static assertNoDuplicateIds(ids: readonly string[], field: string): void {
    if (new Set(ids).size !== ids.length) {
      throw badRequest(`${field} must not contain duplicate ids`, [
        { field, message: 'duplicate ids' },
      ]);
    }
  }
}
