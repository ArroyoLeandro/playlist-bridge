import type { QuotaBucket } from './quota';

/** The platform reported that today's quota is spent. */
export class QuotaExceededError extends Error {
  constructor(readonly bucket: QuotaBucket) {
    super(`YouTube quota exceeded (${bucket})`);
    this.name = 'QuotaExceededError';
  }
}

/** The access token is missing, expired or revoked: the user must connect again. */
export class AuthRequiredError extends Error {
  constructor(readonly platform: 'spotify' | 'youtube') {
    super(`${platform} authorization required`);
    this.name = 'AuthRequiredError';
  }
}

/** Any other API failure, with the platform's reason code when there is one. */
export class ApiError extends Error {
  /**
   * @param itemLevel true when only this one item failed (for example, a video that was
   * removed); false when the whole run should stop (configuration, server or network trouble).
   */
  constructor(
    readonly status: number,
    readonly reason: string,
    message: string,
    readonly itemLevel = false,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
