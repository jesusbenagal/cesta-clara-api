import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['local', 'development', 'test', 'production'])
    .default('local'),

  PORT: z.coerce.number().int().positive().default(3000),

  DATABASE_URL: z.string().url(),

  MERCADONA_API_BASE_URL: z
    .string()
    .url()
    .default('https://tienda.mercadona.es/api'),

  MERCADONA_DEFAULT_POSTAL_CODE: z.string().min(5).max(10).default('28001'),

  MERCADONA_REQUEST_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(10000),

  MERCADONA_SYNC_CRON: z.string().default('0 3 * * *'),

  MERCADONA_SYNC_ENABLED: z.coerce.boolean().default(false),

  MERCADONA_SYNC_REQUEST_DELAY_MS: z.coerce.number().int().min(0).default(250),

  MERCADONA_REQUEST_MAX_RETRIES: z.coerce.number().int().min(0).default(3),

  MERCADONA_REQUEST_RETRY_BASE_DELAY_MS: z.coerce
    .number()
    .int()
    .min(0)
    .default(1000),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>) {
  const result = envSchema.safeParse(config);

  if (!result.success) {
    throw new Error(
      `Invalid environment variables: ${JSON.stringify(
        result.error.flatten().fieldErrors,
        null,
        2,
      )}`,
    );
  }

  return result.data;
}
