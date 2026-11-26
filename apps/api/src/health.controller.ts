import { Controller, Get, Header, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';
import { live, ready, unavailable } from '../../../packages/contracts/src/health.js';

export const CHECK_READINESS = Symbol('CHECK_READINESS');

@Controller('health')
export class HealthController {
  constructor(@Inject(CHECK_READINESS) private readonly checkReadiness: () => Promise<void>) {}

  @Get('live')
  @Header('Cache-Control', 'no-store')
  liveness() {
    return live;
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  async readiness(@Res({ passthrough: true }) response: Response) {
    try {
      await this.checkReadiness();
      return ready;
    } catch {
      response.status(503);
      return unavailable;
    }
  }
}
