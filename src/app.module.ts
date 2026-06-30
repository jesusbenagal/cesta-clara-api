import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';

import { validateEnv } from './config/env.schema';
import { CatalogModule } from './catalog/catalog.module';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { MercadonaModule } from './mercadona/mercadona.module';
import { ProductsModule } from './products/products.module';
import { CategoriesModule } from './categories/categories.module';
import { ShoppingListsModule } from './shopping-lists/shopping-lists.module';
import { PriceTrackingModule } from './price-tracking/price-tracking.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    ScheduleModule.forRoot(),
    DatabaseModule,
    HealthModule,
    MercadonaModule,
    CatalogModule,
    ProductsModule,
    CategoriesModule,
    ShoppingListsModule,
    PriceTrackingModule,
  ],
})
export class AppModule {}
