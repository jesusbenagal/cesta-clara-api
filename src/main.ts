import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import { AppModule } from './app.module';

function parseCorsOrigins(rawOrigins: string): string[] {
  return rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );

  const configService = app.get(ConfigService);

  const corsOrigins = parseCorsOrigins(
    configService.get<string>('APP_CORS_ORIGINS') ?? 'http://localhost:5173',
  );

  app.enableCors({
    origin: corsOrigins,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'x-api-key'],
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Mercadona Checklist API')
    .setDescription(
      'API para checklist de compra, catálogo y evolución de precios.',
    )
    .setVersion('0.1.0')
    .addTag('health')
    .addTag('mercadona')
    .build();

  const documentFactory = () =>
    SwaggerModule.createDocument(app, swaggerConfig);

  SwaggerModule.setup('docs', app, documentFactory);

  const port = configService.getOrThrow<number>('PORT');

  await app.listen(port, '0.0.0.0');
}

void bootstrap();
