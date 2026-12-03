import { Controller, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthContext, OptionalAuth, Public } from '../auth/context';
import { MediaService } from '../core/media.service';
import { RateLimit } from '../core/rate-limit';
import { issueTicket, realtimeUrl } from './ticket';

@ApiTags('realtime')
@Controller('realtime')
export class RealtimeController {
  constructor(private readonly media: MediaService) {}

  /**
   * A one-minute ticket for the live socket. Signed in, it names the session; signed out, it
   * only lets the browser watch open broadcasts.
   */
  @Public() @Post('ticket') @HttpCode(200) @RateLimit(120, 60)
  ticket(@OptionalAuth() a?: AuthContext) {
    return { ticket: issueTicket(a?.user.id ?? null, a?.session.id ?? null), url: realtimeUrl(), media: this.media.enabled };
  }
}
