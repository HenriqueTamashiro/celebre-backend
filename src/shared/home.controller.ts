import { Controller, Get } from '@nestjs/common';

/** GET / — verificação rápida de que o servidor está no ar (túnel, health check). */
@Controller()
export class HomeController {
  @Get()
  home() {
    return { app: 'Celebre', status: 'online' };
  }

  @Get('health')
  health() {
    return console.log('ONLINE');
  }
}
