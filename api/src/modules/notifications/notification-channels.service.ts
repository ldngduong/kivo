import { createHash, randomInt } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { AppConfigService } from '../../config/configuration.js';
import {
  AppException,
  badRequest,
  conflict,
  ErrorCode,
  notFound,
} from '../../common/errors/app-exception.js';
import { DeliveryError } from '../../common/errors/delivery-error.js';
import { describeError } from '../../common/utils/redact.js';
import { newId } from '../../common/utils/id.js';
import { open, seal } from '../../common/utils/secret-box.js';
import { safeEqual } from '../../common/utils/timing-safe.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';
import type { SessionUser } from '../../common/types/request-context.js';
import { NotificationChannelsRepository } from './notification-channels.repository.js';
import { NotificationDispatcher } from './dispatchers/notification-dispatcher.service.js';
import type {
  CreateNotificationChannelDto,
  UpdateNotificationChannelDto,
} from './dto/channel.dto.js';
import {
  toChannelResponse,
  type NotificationChannelResponseDto,
  type TestNotificationChannelResponseDto,
} from './dto/channel.response.js';

const VERIFICATION_TTL_MS = 10 * 60 * 1000;
const MAX_VERIFICATION_ATTEMPTS = 5;
const verificationKey = (channelId: string): string =>
  `myworkspace:channel-verification:${channelId}`;

interface ChannelConfig {
  chatId?: string;
  address?: string;
}

interface PendingVerification {
  hash: string;
  attempts: number;
}

export interface DeliverableChannel {
  id: string;
  type: 'TELEGRAM' | 'EMAIL';
  target: ChannelConfig;
}

/**
 * Notification channels are destinations the owner has proven control over:
 * Telegram chats are verified with a code sent to the chat, and email may only
 * go to the Google-verified address of the account. Configurations are
 * encrypted at rest with AES-256-GCM.
 */
@Injectable()
export class NotificationChannelsService {
  private readonly logger = new Logger(NotificationChannelsService.name);

  constructor(
    private readonly repository: NotificationChannelsRepository,
    private readonly dispatcher: NotificationDispatcher,
    private readonly redis: RedisService,
    private readonly config: AppConfigService,
  ) {}

  async list(userId: string): Promise<NotificationChannelResponseDto[]> {
    const channels = await this.repository.listByUser(userId);
    return channels.map((channel) => this.toResponse(channel));
  }

  async create(
    user: SessionUser,
    dto: CreateNotificationChannelDto,
  ): Promise<NotificationChannelResponseDto> {
    if (dto.type === 'EMAIL') {
      const address = (dto.email ?? user.email).trim().toLowerCase();
      if (address !== user.email.trim().toLowerCase()) {
        throw badRequest(
          'Email notifications can only target the registered email address of the owner',
          undefined,
          ErrorCode.ChannelNotVerified,
        );
      }
      await this.assertDestinationIsNew(user.id, 'EMAIL', { address });
      const channel = await this.repository.create({
        id: newId(),
        userId: user.id,
        type: 'EMAIL',
        encryptedConfig: this.encrypt({ address }),
        // Google already verified this address during sign-in.
        verifiedAt: new Date(),
      });
      return toChannelResponse(channel, address);
    }

    const chatId = dto.chatId?.trim();
    if (!chatId) {
      throw badRequest('chatId is required for Telegram channels');
    }
    if (!(await this.dispatcher.isConfigured(user.id, 'TELEGRAM'))) {
      throw new AppException(
        ErrorCode.ChannelNotConfigured,
        await this.dispatcher.unavailableReason(user.id, 'TELEGRAM'),
        400,
      );
    }
    await this.assertDestinationIsNew(user.id, 'TELEGRAM', { chatId });

    const channel = await this.repository.create({
      id: newId(),
      userId: user.id,
      type: 'TELEGRAM',
      encryptedConfig: this.encrypt({ chatId }),
      verifiedAt: null,
    });

    await this.startVerification(user.id, channel.id, chatId);
    return toChannelResponse(channel, chatId);
  }

  async update(
    user: SessionUser,
    id: string,
    dto: UpdateNotificationChannelDto,
  ): Promise<NotificationChannelResponseDto> {
    const channel = await this.requireChannel(user.id, id);

    if (dto.chatId !== undefined) {
      if (channel.type !== 'TELEGRAM') {
        throw badRequest('Only Telegram channels have a chatId');
      }
      const chatId = dto.chatId.trim();
      await this.assertDestinationIsNew(user.id, 'TELEGRAM', { chatId }, id);
      const updated = await this.repository.update(user.id, id, {
        encryptedConfig: this.encrypt({ chatId }),
        verifiedAt: null,
      });
      if (!updated) {
        throw notFound('Notification channel not found');
      }
      await this.startVerification(user.id, id, chatId);
      return toChannelResponse(updated, chatId);
    }

    const updated = await this.repository.update(user.id, id, {
      enabled: dto.enabled,
    });
    if (!updated) {
      throw notFound('Notification channel not found');
    }
    return this.toResponse(updated);
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.redis.delete(verificationKey(id));
    const deleted = await this.repository.delete(userId, id);
    if (!deleted) {
      throw notFound('Notification channel not found');
    }
  }

  /** Sends the verification code again for an unverified Telegram channel. */
  async resendVerification(
    userId: string,
    id: string,
  ): Promise<NotificationChannelResponseDto> {
    const channel = await this.requireChannel(userId, id);
    if (channel.type !== 'TELEGRAM') {
      throw badRequest('Only Telegram channels need verification');
    }
    if (channel.verifiedAt) {
      throw badRequest(
        'This channel is already verified',
        undefined,
        ErrorCode.ChannelAlreadyVerified,
      );
    }
    const chatId = this.readConfig(channel).chatId;
    if (!chatId) {
      throw badRequest('This channel has no chat id');
    }
    await this.startVerification(userId, id, chatId);
    return this.toResponse(channel);
  }

  async verify(
    userId: string,
    id: string,
    code: string,
  ): Promise<NotificationChannelResponseDto> {
    const channel = await this.requireChannel(userId, id);
    if (channel.verifiedAt) {
      return this.toResponse(channel);
    }

    const key = verificationKey(id);
    const raw = await this.redis.get(key);
    if (!raw) {
      throw badRequest(
        'No verification is pending for this channel. Send a new code.',
        undefined,
        ErrorCode.ChannelNotVerified,
      );
    }

    let pending: PendingVerification;
    try {
      pending = JSON.parse(raw) as PendingVerification;
    } catch {
      await this.redis.delete(key);
      throw badRequest('Verification state is invalid. Send a new code.');
    }

    if (pending.attempts >= MAX_VERIFICATION_ATTEMPTS) {
      await this.redis.delete(key);
      throw badRequest(
        'Too many incorrect codes. Send a new code.',
        undefined,
        ErrorCode.TooManyAttempts,
      );
    }

    const expected = createHash('sha256').update(code, 'utf8').digest('hex');
    if (!safeEqual(expected, pending.hash)) {
      pending.attempts += 1;
      if (pending.attempts >= MAX_VERIFICATION_ATTEMPTS) {
        await this.redis.delete(key);
      } else {
        const remainingTtlMs = await this.redis.client.pttl(key);
        const ttl = remainingTtlMs > 0 ? remainingTtlMs : VERIFICATION_TTL_MS;
        await this.redis.set(key, JSON.stringify(pending), ttl);
      }
      throw badRequest('The verification code is incorrect', {
        attemptsLeft: Math.max(0, MAX_VERIFICATION_ATTEMPTS - pending.attempts),
      });
    }

    const verified = await this.repository.update(userId, id, {
      verifiedAt: new Date(),
    });
    await this.redis.delete(key);
    if (!verified) {
      throw notFound('Notification channel not found');
    }
    this.logger.log(`Notification channel ${id} verified`);
    return this.toResponse(verified);
  }

  async test(
    userId: string,
    id: string,
  ): Promise<TestNotificationChannelResponseDto> {
    const channel = await this.requireChannel(userId, id);
    if (!channel.verifiedAt) {
      throw badRequest(
        'Verify this channel before sending a test notification',
        undefined,
        ErrorCode.ChannelNotVerified,
      );
    }
    try {
      await this.dispatcher.sendTest(
        userId,
        channel.type,
        this.readConfig(channel),
      );
      return { delivered: true };
    } catch (error) {
      if (error instanceof AppException) {
        throw error;
      }
      return {
        delivered: false,
        message:
          error instanceof DeliveryError ? error.message : describeError(error),
      };
    }
  }

  /** Channels that a reminder may be delivered to, with decrypted targets. */
  async listDeliverableChannels(userId: string): Promise<DeliverableChannel[]> {
    let channels = await this.repository.listDeliverable(userId);
    if (channels.length === 0) {
      // Only auto-provision default email when the owner has no channels at all;
      // never override channels the owner explicitly paused (enabled: false).
      const allChannels = await this.repository.listByUser(userId);
      if (allChannels.length === 0) {
        const user = await this.repository.findUserById(userId);
        const userAddress = user?.email ?? '';
        const emailChannel = await this.repository.ensureEmailChannel(
          userId,
          this.encrypt({ address: userAddress }),
        );
        channels = [emailChannel];
      }
    }
    return channels.map((channel) => ({
      id: channel.id,
      type: channel.type,
      target: this.readConfig(channel),
    }));
  }

  // ------------------------------------------------------------------ helpers

  private async requireChannel(userId: string, id: string) {
    const channel = await this.repository.findById(userId, id);
    if (!channel) {
      throw notFound('Notification channel not found');
    }
    return channel;
  }

  private toResponse(
    channel: Parameters<typeof toChannelResponse>[0],
  ): NotificationChannelResponseDto {
    const config = this.readConfig(channel);
    return toChannelResponse(channel, config.chatId ?? config.address ?? '');
  }

  private async startVerification(
    userId: string,
    channelId: string,
    chatId: string,
  ): Promise<void> {
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const hash = createHash('sha256').update(code, 'utf8').digest('hex');
    await this.redis.set(
      verificationKey(channelId),
      JSON.stringify({ hash, attempts: 0 } satisfies PendingVerification),
      VERIFICATION_TTL_MS,
    );
    try {
      await this.dispatcher.sendTelegramVerification(userId, chatId, code);
    } catch (error) {
      await this.redis.delete(verificationKey(channelId));
      const message = describeError(error);
      this.logger.warn(`Could not send Telegram verification: ${message}`);
      throw new AppException(
        ErrorCode.ChannelUnreachable,
        `The bot could not message this chat: ${message}. Send /start to the bot from that chat and try again.`,
        400,
      );
    }
  }

  private async assertDestinationIsNew(
    userId: string,
    type: 'TELEGRAM' | 'EMAIL',
    destination: ChannelConfig,
    ignoreChannelId?: string,
  ): Promise<void> {
    const channels = await this.repository.listByUser(userId);
    const duplicate = channels.some((channel) => {
      if (channel.type !== type || channel.id === ignoreChannelId) {
        return false;
      }
      const config = this.readConfig(channel);
      return type === 'TELEGRAM'
        ? config.chatId === destination.chatId
        : config.address === destination.address;
    });
    if (duplicate) {
      throw conflict(
        type === 'TELEGRAM'
          ? 'This Telegram chat is already linked'
          : 'This email address is already linked',
        ErrorCode.DuplicateResource,
      );
    }
  }

  private encrypt(config: ChannelConfig): string {
    return seal(JSON.stringify(config), this.config.encryptionKey);
  }

  private readConfig(channel: { encryptedConfig: string }): ChannelConfig {
    try {
      return JSON.parse(
        open(channel.encryptedConfig, this.config.encryptionKey),
      ) as ChannelConfig;
    } catch {
      this.logger.error('Stored channel configuration cannot be decrypted');
      return {};
    }
  }
}
