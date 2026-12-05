import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { EmbeddingEntityType } from '../../generated/prisma/client.js';
import {
  AppException,
  ErrorCode,
  notFound,
} from '../../common/errors/app-exception.js';
import { newId } from '../../common/utils/id.js';
import { describeError } from '../../common/utils/redact.js';
import { cleanText } from '../../common/utils/text.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { ProviderConfigService } from '../settings/provider-config.service.js';
import { AiClientService } from './ai-client.service.js';
import type {
  AiBookmarkSummaryResponseDto,
  AiChecklistSuggestionResponseDto,
  AiReindexResponseDto,
} from './dto/ai.response.js';

@Injectable()
export class AiEnrichmentService {
  private readonly logger = new Logger(AiEnrichmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly providers: ProviderConfigService,
    private readonly aiClient: AiClientService,
  ) {}

  async summarizeBookmark(
    workspaceId: string,
    userId: string,
    bookmarkId: string,
  ): Promise<AiBookmarkSummaryResponseDto> {
    const config = await this.requireAiConfig(userId);

    const bookmark = await this.prisma.bookmark.findFirst({
      where: { id: bookmarkId, workspaceId },
      include: {
        snapshot: { select: { contentText: true, markdownContent: true } },
        workspace: {
          select: {
            owner: { select: { preferredLocale: true } },
            tags: { select: { name: true }, take: 40 },
          },
        },
      },
    });
    if (!bookmark) {
      throw notFound('Bookmark not found');
    }

    const locale =
      bookmark.workspace.owner?.preferredLocale === 'en' ? 'en' : 'vi';
    const existingTags = bookmark.workspace.tags.map((t) => t.name);
    const sourceText =
      bookmark.snapshot?.contentText ||
      bookmark.snapshot?.markdownContent ||
      bookmark.description ||
      bookmark.title ||
      bookmark.url;

    const systemPrompt =
      'You are a concise personal knowledge assistant. Return strict JSON with shape {"summary": string, "suggestedTags": string[]}. ' +
      `Write the summary in ${locale === 'en' ? 'English' : 'Vietnamese'} as 3 concise bullet points (prefix each line with "- "). ` +
      'Provide 2 to 5 lowercase single-word or hyphenated tags, preferring existing workspace tags when relevant.';

    const userPrompt = [
      `URL: ${bookmark.url}`,
      bookmark.title ? `Title: ${bookmark.title}` : '',
      existingTags.length > 0
        ? `Existing workspace tags: ${existingTags.join(', ')}`
        : '',
      'Content:',
      sourceText.slice(0, 6_000),
    ]
      .filter(Boolean)
      .join('\n');

    const raw = await this.aiClient.completeText(
      config,
      systemPrompt,
      userPrompt,
    );
    const parsed = parseJsonObject<{
      summary?: string | string[];
      suggestedTags?: string[];
    }>(raw);
    const parsedSummary = Array.isArray(parsed?.summary)
      ? parsed.summary
          .map((line) => String(line ?? '').trim())
          .filter(Boolean)
          .join('\n')
      : typeof parsed?.summary === 'string'
        ? parsed.summary.trim()
        : '';
    const summary = (parsedSummary || raw.trim()).slice(0, 2_000);
    const suggestedTags = Array.isArray(parsed?.suggestedTags)
      ? parsed.suggestedTags
          .map((t) => cleanText(String(t), 32).toLowerCase())
          .filter(Boolean)
          .slice(0, 5)
      : [];

    await this.prisma.bookmark.update({
      where: { id: bookmark.id },
      data: { aiSummary: summary },
    });

    return {
      bookmarkId: bookmark.id,
      summary,
      suggestedTags,
    };
  }

  async suggestTaskChecklist(
    workspaceId: string,
    userId: string,
    taskId: string,
  ): Promise<AiChecklistSuggestionResponseDto> {
    const config = await this.requireAiConfig(userId);

    const task = await this.prisma.task.findFirst({
      where: { id: taskId, workspaceId },
      include: {
        checklist: { orderBy: { position: 'asc' }, select: { text: true } },
        workspace: { select: { owner: { select: { preferredLocale: true } } } },
      },
    });
    if (!task) {
      throw notFound('Task not found');
    }

    const locale = task.workspace.owner?.preferredLocale === 'en' ? 'en' : 'vi';
    const systemPrompt =
      'You break tasks into short, concrete checklist steps. Return strict JSON: {"suggestions": string[]}. ' +
      `Write 3 to 6 concise actionable subtasks in ${locale === 'en' ? 'English' : 'Vietnamese'} without duplicating existing items.`;

    const userPrompt = [
      `Task: ${task.title}`,
      task.description
        ? `Description: ${task.description.slice(0, 3_000)}`
        : '',
      task.checklist.length > 0
        ? `Existing checklist items:\n${task.checklist.map((c) => `- ${c.text}`).join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const raw = await this.aiClient.completeText(
      config,
      systemPrompt,
      userPrompt,
    );
    const parsed = parseJsonObject<{ suggestions?: string[] }>(raw);
    const suggestions = Array.isArray(parsed?.suggestions)
      ? parsed.suggestions
          .map((item) => cleanText(String(item), 160))
          .filter(Boolean)
          .slice(0, 6)
      : raw
          .split(/\r?\n/)
          .map((line) => cleanText(line.replace(/^[-*\d.)\s]+/, ''), 160))
          .filter(Boolean)
          .slice(0, 6);

    return { taskId: task.id, suggestions };
  }

  async reindexWorkspaceEmbeddings(
    workspaceId: string,
    userId: string,
  ): Promise<AiReindexResponseDto> {
    const config = await this.requireAiConfig(userId);
    if (config.provider === 'anthropic') {
      throw new AppException(
        ErrorCode.BadRequest,
        'Anthropic does not provide an embeddings endpoint; use OpenAI, Ollama, or an OpenAI-compatible endpoint for semantic search.',
        400,
      );
    }

    const [tasks, bookmarks, notes, existing] = await Promise.all([
      this.prisma.task.findMany({
        where: { workspaceId, archivedAt: null },
        take: 150,
        select: { id: true, title: true, description: true },
      }),
      this.prisma.bookmark.findMany({
        where: { workspaceId },
        take: 150,
        select: {
          id: true,
          title: true,
          description: true,
          url: true,
          aiSummary: true,
        },
      }),
      this.prisma.note.findMany({
        where: { workspaceId, archivedAt: null },
        take: 150,
        select: { id: true, title: true, content: true },
      }),
      this.prisma.embedding.findMany({
        where: { workspaceId },
        select: { entityType: true, entityId: true, contentHash: true },
      }),
    ]);

    const hashByKey = new Map(
      existing.map((e) => [`${e.entityType}:${e.entityId}`, e.contentHash]),
    );

    const targets: Array<{
      entityType: EmbeddingEntityType;
      entityId: string;
      text: string;
    }> = [
      ...tasks.map((t) => ({
        entityType: 'TASK' as EmbeddingEntityType,
        entityId: t.id,
        text: `${t.title}\n${t.description ?? ''}`.trim(),
      })),
      ...bookmarks.map((b) => ({
        entityType: 'BOOKMARK' as EmbeddingEntityType,
        entityId: b.id,
        text: `${b.title ?? ''}\n${b.description ?? ''}\n${b.aiSummary ?? ''}\n${b.url}`.trim(),
      })),
      ...notes.map((n) => ({
        entityType: 'NOTE' as EmbeddingEntityType,
        entityId: n.id,
        text: `${n.title}\n${n.content.slice(0, 4_000)}`.trim(),
      })),
    ];

    let indexed = 0;
    let skippedUnchanged = 0;

    for (const item of targets) {
      const contentHash = createHash('sha256')
        .update(`${config.model}:${item.text}`)
        .digest('hex');
      if (
        hashByKey.get(`${item.entityType}:${item.entityId}`) === contentHash
      ) {
        skippedUnchanged += 1;
        continue;
      }

      const vector = await this.aiClient.embedText(config, item.text);
      if (!vector) continue;

      await this.prisma.embedding.upsert({
        where: {
          entityType_entityId: {
            entityType: item.entityType,
            entityId: item.entityId,
          },
        },
        create: {
          id: newId(),
          workspaceId,
          entityType: item.entityType,
          entityId: item.entityId,
          model: config.model,
          contentHash,
          vector,
        },
        update: {
          model: config.model,
          contentHash,
          vector,
        },
      });
      indexed += 1;
    }

    return { indexed, skippedUnchanged };
  }

  /**
   * Optional hybrid semantic boost for SearchService: returns top entity IDs
   * whose cosine similarity >= 0.45. Fails softly (returns empty maps) if AI
   * is disabled or no embeddings exist.
   */
  async findSemanticMatches(
    workspaceId: string,
    userId: string,
    query: string,
    limit: number,
  ): Promise<{ taskIds: string[]; bookmarkIds: string[]; noteIds: string[] }> {
    const empty = { taskIds: [], bookmarkIds: [], noteIds: [] };
    try {
      const config = await this.providers.getAi(userId);
      if (!config || config.provider === 'anthropic') {
        return empty;
      }
      const rows = await this.prisma.embedding.findMany({
        where: { workspaceId },
        take: 500,
        orderBy: { updatedAt: 'desc' },
        select: { entityType: true, entityId: true, vector: true },
      });
      if (rows.length === 0) {
        return empty;
      }
      const queryVec = await this.aiClient.embedText(config, query);
      if (!queryVec) {
        return empty;
      }

      const scored = rows
        .map((row) => ({
          entityType: row.entityType,
          entityId: row.entityId,
          score: cosineSimilarity(queryVec, row.vector),
        }))
        .filter((row) => row.score >= 0.45)
        .sort((a, b) => b.score - a.score);

      return {
        taskIds: scored
          .filter((r) => r.entityType === 'TASK')
          .slice(0, limit)
          .map((r) => r.entityId),
        bookmarkIds: scored
          .filter((r) => r.entityType === 'BOOKMARK')
          .slice(0, limit)
          .map((r) => r.entityId),
        noteIds: scored
          .filter((r) => r.entityType === 'NOTE')
          .slice(0, limit)
          .map((r) => r.entityId),
      };
    } catch (err) {
      this.logger.debug(`Semantic search boost skipped: ${describeError(err)}`);
      return empty;
    }
  }

  private async requireAiConfig(userId: string) {
    const config = await this.providers.getAi(userId);
    if (!config) {
      throw new AppException(
        ErrorCode.ChannelNotConfigured,
        'BYOK AI is not enabled or configured. Configure an AI provider in Settings first.',
        400,
      );
    }
    return config;
  }
}

export function cosineSimilarity(
  a: readonly number[],
  b: readonly number[],
): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const av = a[i]!;
    const bv = b[i]!;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

function parseJsonObject<T>(raw: string): T | null {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced?.[1]?.trim() || trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }
  try {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as T;
  } catch {
    return null;
  }
}
