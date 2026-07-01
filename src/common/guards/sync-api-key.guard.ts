import {
  CanActivate,
  ExecutionContext,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

type RequestWithHeaders = {
  headers: Record<string, string | string[] | undefined>;
};

@Injectable()
export class SyncApiKeyGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const syncApiKey = this.configService.get<string>('SYNC_API_KEY');

    if (!syncApiKey) {
      throw new InternalServerErrorException('SYNC_API_KEY is not configured');
    }

    const request = context.switchToHttp().getRequest<RequestWithHeaders>();

    const rawApiKey = request.headers['x-api-key'];
    const providedApiKey = Array.isArray(rawApiKey) ? rawApiKey[0] : rawApiKey;

    if (!providedApiKey || providedApiKey !== syncApiKey) {
      throw new UnauthorizedException('Invalid API key');
    }

    return true;
  }
}
