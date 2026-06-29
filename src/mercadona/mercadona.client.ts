import {
  BadGatewayException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  MercadonaCategoriesResponse,
  MercadonaCategory,
  MercadonaPostalCodeChangeResponse,
  MercadonaProductDetail,
} from './mercadona.types';

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
};

@Injectable()
export class MercadonaClient {
  private readonly logger = new Logger(MercadonaClient.name);

  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly retryBaseDelayMs: number;

  constructor(private readonly configService: ConfigService) {
    this.baseUrl = this.configService
      .getOrThrow<string>('MERCADONA_API_BASE_URL')
      .replace(/\/$/, '');

    this.timeoutMs = this.configService.getOrThrow<number>(
      'MERCADONA_REQUEST_TIMEOUT_MS',
    );

    this.maxRetries = this.configService.getOrThrow<number>(
      'MERCADONA_REQUEST_MAX_RETRIES',
    );

    this.retryBaseDelayMs = this.configService.getOrThrow<number>(
      'MERCADONA_REQUEST_RETRY_BASE_DELAY_MS',
    );
  }

  async changePostalCode(
    postalCode: string,
  ): Promise<MercadonaPostalCodeChangeResponse> {
    const response = await this.requestWithResponse<unknown>(
      '/postal-codes/actions/change-pc/',
      {
        method: 'PUT',
        body: {
          new_postal_code: postalCode,
        },
      },
    );

    return {
      postalCode: response.headers.get('x-customer-pc') ?? postalCode,
      warehouse: response.headers.get('x-customer-wh'),
      raw: response.data,
    };
  }

  async getCategories(): Promise<MercadonaCategoriesResponse> {
    return this.request<MercadonaCategoriesResponse>('/categories/');
  }

  async getCategory(categoryId: string): Promise<MercadonaCategory> {
    return this.request<MercadonaCategory>(`/categories/${categoryId}/`);
  }

  async getProduct(productId: string): Promise<MercadonaProductDetail> {
    return this.request<MercadonaProductDetail>(`/products/${productId}/`);
  }

  private async request<T>(
    path: string,
    options: RequestOptions = {},
  ): Promise<T> {
    let lastError: unknown;

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      try {
        const response = await this.requestWithResponse<T>(path, options);

        return response.data;
      } catch (error) {
        lastError = error;

        const shouldRetry = this.shouldRetry(error);

        if (!shouldRetry || attempt === this.maxRetries) {
          throw error;
        }

        const delayMs = this.retryBaseDelayMs * Math.pow(2, attempt);

        this.logger.warn({
          message: 'Retrying Mercadona request',
          path,
          attempt: attempt + 1,
          nextAttempt: attempt + 2,
          delayMs,
        });

        await this.delay(delayMs);
      }
    }

    throw lastError;
  }

  private async requestWithResponse<T>(
    path: string,
    options: RequestOptions = {},
  ): Promise<{
    data: T;
    headers: Headers;
  }> {
    const url = this.buildUrl(path, options.query);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(url, {
        method: options.method ?? 'GET',
        headers: this.buildHeaders(options),
        body:
          options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller.signal,
      });

      if (response.status === 404) {
        throw new NotFoundException(`Mercadona resource not found: ${path}`);
      }

      if (!response.ok) {
        const responseText = await response.text();

        this.logger.warn({
          message: 'Mercadona API error',
          status: response.status,
          path,
          responseText,
        });

        throw new BadGatewayException(
          `Mercadona API responded with status ${response.status}`,
        );
      }

      const text = await response.text();

      const data = text ? (JSON.parse(text) as T) : ({} as T);

      return {
        data,
        headers: response.headers,
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      if (error instanceof BadGatewayException) {
        throw error;
      }

      this.logger.error({
        message: 'Mercadona request failed',
        path,
        error: error as unknown,
      });

      throw new BadGatewayException('Mercadona API request failed');
    } finally {
      clearTimeout(timeout);
    }
  }

  private buildUrl(
    path: string,
    query?: Record<string, string | number | boolean | undefined>,
  ): string {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const url = new URL(`${this.baseUrl}${normalizedPath}`);

    Object.entries(query ?? {}).forEach(([key, value]) => {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    });

    return url.toString();
  }

  private buildHeaders(options: RequestOptions): HeadersInit {
    const headers: HeadersInit = {
      accept: 'application/json',
    };

    if (options.body !== undefined) {
      headers['content-type'] = 'application/json';
    }

    return headers;
  }

  private shouldRetry(error: unknown): boolean {
    if (error instanceof NotFoundException) {
      return false;
    }

    return true;
  }

  private delay(ms: number): Promise<void> {
    if (ms <= 0) {
      return Promise.resolve();
    }

    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
