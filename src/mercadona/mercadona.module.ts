import { Module } from '@nestjs/common';

import { MercadonaClient } from './mercadona.client';
import { MercadonaController } from './mercadona.controller';
import { MercadonaMapper } from './mercadona.mapper';

@Module({
  controllers: [MercadonaController],
  providers: [MercadonaClient, MercadonaMapper],
  exports: [MercadonaClient, MercadonaMapper],
})
export class MercadonaModule {}
