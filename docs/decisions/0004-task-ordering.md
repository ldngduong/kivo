# 0004 — Dense integer positions reindexed in serializable transactions

Status: accepted (2026-11-19)

## Context

Boards, columns, tasks and checklist items are user-ordered, and drag-and-drop
must persist exactly (blueprint: "task CRUD, … drag/drop and persistent
ordering", `POST /tasks/:id/move`, `POST /columns/reorder`). Options are dense
integers, fractional indexes (LexoRank-style) or a linked list. A personal
workspace has tens to low hundreds of items per column.

## Decision

Store a zero-based integer `position`. On a move:

1. open a `SERIALIZABLE` transaction (retried on `P2034`),
2. load the ids of the source and target columns ordered by `(position, createdAt)`,
3. splice the moved id at the clamped target index,
4. rewrite positions densely for every affected list.

Creates append with `max(position) + 1`; deletes reindex the column. Boards and
columns follow the same approach.

## Consequences

- Ordering is exact and trivially inspectable; no gaps, no rebalancing jobs.
- A move costs O(n) small updates inside one transaction — negligible at this
  scale, and the transaction count stays bounded (the API never loops over
  requests).
- Concurrent moves serialize: the second transaction retries and sees the first
  result, so positions cannot interleave.
- Very large boards (thousands of tasks in one column) would need a different
  scheme; the blueprint scopes the product to a personal workspace.

## Alternatives

- Fractional/lexicographic ranks: fewer writes per move, but string growth,
  rebalancing logic and harder reasoning for a Vue optimist.
- Linked list: every move touches two rows, but reading a column requires a
  recursive query and corruption is easy.
