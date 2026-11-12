import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { CurrentUserId } from './decorators/current-user-id.decorator';
import { LoginDto } from './dto/login.dto';
import { MicrosoftLoginDto } from './dto/microsoft-login.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

/**
 * POST /auth/login { email, password }       → { accessToken }
 * POST /auth/microsoft { accessToken }        → { accessToken } (o do Celebre)
 * GET  /auth/me    Authorization: Bearer ...  → { id, name, email, role }
 *
 * Não há cadastro público: só administradores usam a API (o primeiro vem do AdminBootstrap).
 */
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /** 5 tentativas por minuto por IP; a 6ª recebe HTTP 429. */
  @Post('login')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async login(@Body() dto: LoginDto) {
    return { accessToken: await this.authService.login(dto.email, dto.password) };
  }

  @Post('microsoft')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async loginWithMicrosoft(@Body() dto: MicrosoftLoginDto) {
    return {
      accessToken: await this.authService.loginWithMicrosoft(dto.accessToken),
    };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUserId() userId: string) {
    return this.authService.getProfile(userId);
  }
}
