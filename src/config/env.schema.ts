import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['local', 'development', 'test', 'production'])
    .default('local'),

  PORT: z.coerce.number().default(3000),

  DATABASE_URL: z.string().url(),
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
