import { Module } from '@nestjs/common';

import { MercadonaClient } from './mercadona.client';
import { MercadonaController } from './mercadona.controller';

@Module({
  controllers: [MercadonaController],
  providers: [MercadonaClient],
  exports: [MercadonaClient],
})
export class MercadonaModule {}
