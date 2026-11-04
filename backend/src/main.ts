import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { GlobalHttpExceptionFilter } from './common/http-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  const logger = new Logger('Bootstrap');

  app.setGlobalPrefix('api/v1');
  app.use(helmet());
  app.use(cookieParser());

  // 1.4: Cấu hình trust proxy đúng số tầng, không tin mù quáng X-Forwarded-For.
  // Mặc định 1 tầng nginx. req.ip lúc này mới là IP thật của client để giới hạn tốc độ.
  const trustProxyHops = config.get<number>('trustProxyHops') ?? 1;
  try {
    app.getHttpAdapter().getInstance().set('trust proxy', trustProxyHops);
  } catch {
    logger.warn('Không cấu hình được trust proxy, giới hạn tốc độ có thể gom chung IP');
  }

  app.enableCors({
    origin: (config.get<string>('frontendUrl') ?? process.env.FRONTEND_URL ?? 'http://localhost:5173').split(','),
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useGlobalFilters(new GlobalHttpExceptionFilter());

  // 1.2 + 2.5: Chỉ bật Swagger ở môi trường phát triển khi SWAGGER_ENABLED=true.
  const swaggerEnabled = config.get<boolean>('swaggerEnabled') ?? false;
  if (swaggerEnabled) {
    const docConfig = new DocumentBuilder()
      .setTitle('Toan Trung WMS - Auth API')
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, docConfig);
    SwaggerModule.setup('api/docs', app, document);
  } else {
    logger.log('Swagger đã tắt ở môi trường này (SWAGGER_ENABLED=false)');
  }

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
}
void bootstrap();
