import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import {
  JOB_EXTRACT_BOOKMARK_METADATA,
  METADATA_JOB_ATTEMPTS,
  METADATA_JOB_BACKOFF_MS,
  QUEUE_BOOKMARK_METADATA,
} from '../infrastructure/queue/queue.constants.js';

export interface MetadataJobData {
  bookmarkId: string;
  workspaceId: string;
  userId?: string;
  /** The URL as it was when the job was scheduled; re-checked by the worker. */
  url: string;
  requestedAt: string;
}

/**
 * Producer for bookmark preview extraction. Jobs are debounced per bookmark by
 * embedding a timestamp in the job id, so a refresh always schedules a new run
 * while duplicate schedules of the same request collapse.
 */
@Injectable()
export class MetadataQueue {
  constructor(
    @InjectQueue(QUEUE_BOOKMARK_METADATA)
    private readonly queue: Queue<MetadataJobData>,
  ) {}

  async enqueue(input: {
    bookmarkId: string;
    workspaceId: string;
    userId?: string;
    url: string;
  }): Promise<void> {
    const requestedAt = new Date().toISOString();
    await this.queue.add(
      JOB_EXTRACT_BOOKMARK_METADATA,
      { ...input, requestedAt },
      {
        jobId: `metadata:${input.bookmarkId}:${Date.now()}`,
        attempts: METADATA_JOB_ATTEMPTS,
        backoff: { type: 'exponential', delay: METADATA_JOB_BACKOFF_MS },
        removeOnComplete: true,
        removeOnFail: { age: 7 * 24 * 60 * 60, count: 500 },
      },
    );
  }
}
