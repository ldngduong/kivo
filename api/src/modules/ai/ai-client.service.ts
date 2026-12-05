import { Injectable } from '@nestjs/common';
import ipaddr from 'ipaddr.js';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { describeError, redactSecrets } from '../../common/utils/redact.js';
import {
  parseSafeHttpUrl,
  resolvePublicAddresses,
  UnsafeUrlError,
} from '../bookmarks/metadata/url-safety.js';
import type { AiProviderConfig } from '../settings/provider-config.service.js';

const AI_TIMEOUT_MS = 30_000;
const MAX_AI_RESPONSE_BYTES = 2 * 1024 * 1024;
const BLOCKED_LOCAL_RANGES = new Set([
  'linkLocal',
  'unspecified',
  'carrierGradeNat',
  'multicast',
  'broadcast',
  'reserved',
]);

function isMetadataOrLinkLocalHost(hostname: string): boolean {
  const bare = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (bare === 'metadata.google.internal' || bare === 'metadata.goog') {
    return true;
  }
  if (ipaddr.isValid(bare)) {
    const parsed = ipaddr.process(bare);
    return BLOCKED_LOCAL_RANGES.has(parsed.range());
  }
  return false;
}

@Injectable()
export class AiClientService {
  /**
   * Validates outbound AI URLs.
   * Remote providers enforce strict SSRF public-DNS validation; `ollama` is
   * allowed to target localhost/self-hosted LAN endpoints while still blocking
   * cloud metadata/link-local addresses and embedded credentials.
   */
  private async validateBaseUrl(config: AiProviderConfig): Promise<string> {
    const clean = config.baseUrl.trim().replace(/\/+$/, '');
    if (config.provider === 'ollama') {
      let parsed: URL;
      try {
        parsed = new URL(clean);
      } catch {
        throw new AppException(ErrorCode.BlockedUrl, 'Invalid Ollama URL', 400);
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new AppException(
          ErrorCode.BlockedUrl,
          'Ollama URL must use http:// or https://',
          400,
        );
      }
      if (parsed.username || parsed.password) {
        throw new AppException(
          ErrorCode.BlockedUrl,
          'Ollama URL must not embed credentials',
          400,
        );
      }
      if (isMetadataOrLinkLocalHost(parsed.hostname)) {
        throw new AppException(
          ErrorCode.BlockedUrl,
          'Blocked metadata or link-local address',
          400,
        );
      }
      return parsed.toString().replace(/\/+$/, '');
    }

    try {
      const safe = parseSafeHttpUrl(clean);
      const addrs = await resolvePublicAddresses(safe.hostname);
      if (addrs.length === 0) {
        throw new UnsafeUrlError('AI provider host is not publicly reachable');
      }
      return safe.toString().replace(/\/+$/, '');
    } catch (error) {
      if (error instanceof UnsafeUrlError) {
        throw new AppException(ErrorCode.BlockedUrl, error.message, 400);
      }
      throw error;
    }
  }

  async completeText(
    config: AiProviderConfig,
    systemPrompt: string,
    userPrompt: string,
  ): Promise<string> {
    const baseUrl = await this.validateBaseUrl(config);

    if (config.provider === 'anthropic') {
      const res = await this.fetchJson<{
        content?: Array<{ type?: string; text?: string }>;
      }>(`${baseUrl}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': config.apiKey ?? '',
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: config.model,
          max_tokens: 800,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
        }),
      });
      const text = res.content
        ?.filter((c) => c.type === 'text' && c.text)
        .map((c) => c.text)
        .join('\n')
        .trim();
      if (!text) {
        throw new Error('Empty response from Anthropic');
      }
      return text;
    }

    if (config.provider === 'ollama') {
      const res = await this.fetchJson<{
        message?: { content?: string };
      }>(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: config.model,
          stream: false,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      const text = res.message?.content?.trim();
      if (!text) {
        throw new Error('Empty response from Ollama');
      }
      return text;
    }

    // OpenAI and OpenAI-compatible endpoints
    const res = await this.fetchJson<{
      choices?: Array<{ message?: { content?: string } }>;
    }>(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    const text = res.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error('Empty response from AI provider');
    }
    return text;
  }

  async embedText(
    config: AiProviderConfig,
    text: string,
  ): Promise<number[] | null> {
    if (config.provider === 'anthropic') {
      return null;
    }
    const baseUrl = await this.validateBaseUrl(config);
    const input = text.trim().slice(0, 8_000);
    if (!input) return null;

    if (config.provider === 'ollama') {
      const res = await this.fetchJson<{ embedding?: number[] }>(
        `${baseUrl}/api/embeddings`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: config.model,
            prompt: input,
          }),
        },
      );
      return Array.isArray(res.embedding) && res.embedding.length > 0
        ? res.embedding
        : null;
    }

    const res = await this.fetchJson<{
      data?: Array<{ embedding?: number[] }>;
    }>(`${baseUrl}/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: 'text-embedding-3-small',
        input,
      }),
    });
    const vec = res.data?.[0]?.embedding;
    return Array.isArray(vec) && vec.length > 0 ? vec : null;
  }

  private async fetchJson<T>(url: string, init: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(AI_TIMEOUT_MS),
      });
    } catch (error) {
      throw new AppException(
        ErrorCode.ChannelUnreachable,
        `AI provider request failed: ${describeError(error)}`,
        502,
      );
    }

    if (!response.ok) {
      const body = await this.readBoundedText(response, 1_024).catch(() => '');
      throw new AppException(
        ErrorCode.ChannelUnreachable,
        `AI provider returned HTTP ${response.status}: ${redactSecrets(body).slice(0, 200)}`,
        502,
      );
    }

    const rawText = await this.readBoundedText(response, MAX_AI_RESPONSE_BYTES);
    try {
      return JSON.parse(rawText) as T;
    } catch {
      throw new AppException(
        ErrorCode.ChannelUnreachable,
        'AI provider returned malformed JSON',
        502,
      );
    }
  }

  private async readBoundedText(
    response: Response,
    maxBytes: number,
  ): Promise<string> {
    const contentLength = Number(response.headers.get('content-length') ?? 0);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new AppException(
        ErrorCode.ChannelUnreachable,
        'AI provider response exceeded size limit',
        502,
      );
    }
    const reader = response.body?.getReader();
    if (!reader) {
      return (await response.text()).slice(0, maxBytes);
    }
    const chunks: Uint8Array[] = [];
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        received += value.byteLength;
        if (received > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new AppException(
            ErrorCode.ChannelUnreachable,
            'AI provider response exceeded size limit',
            502,
          );
        }
        chunks.push(value);
      }
    }
    return Buffer.concat(chunks).toString('utf8');
  }
}
