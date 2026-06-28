import { ConfigService } from '@nestjs/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { PG_POOL, DRIZZLE } from './database.constants';
import * as schema from './schema';

export const databaseProviders = [
  {
    provide: PG_POOL,
    inject: [ConfigService],
    useFactory: (configService: ConfigService) => {
      return new Pool({
        connectionString: configService.getOrThrow<string>('DATABASE_URL'),
      });
    },
  },
  {
    provide: DRIZZLE,
    inject: [PG_POOL],
    useFactory: (pool: Pool) => {
      return drizzle(pool, { schema });
    },
  },
];
