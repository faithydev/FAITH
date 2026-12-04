import { Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { supportAssignBody, supportGuestBody, supportMessageBody, supportRateBody, supportStartBody } from '@faith/validators';
import type { Request } from 'express';
import type { z } from 'zod';
import { Auth, AuthContext, OptionalAuth, Public, RequirePermission } from '../auth/context';
import { badRequest } from '../core/errors';
import { RateLimit } from '../core/rate-limit';
import { QText, ZBody } from '../core/zod';
import { SupportService, type Who } from './support.service';

/** A visitor's chat secret travels in a header (never in the address, which ends up in logs). */
function who(a: AuthContext | undefined, req: Request, bodySecret?: string): Who {
  if (a) return { userId: a.user.id };
  const header = req.headers['x-support-secret'];
  const secret = (Array.isArray(header) ? header[0] : header) ?? bodySecret;
  if (!secret || secret.length < 24 || secret.length > 100) return {};
  return { guestSecret: secret };
}

function since(after?: string) {
  if (!after) return undefined;
  const d = new Date(after);
  if (Number.isNaN(d.getTime())) throw badRequest('INVALID_DATE');
  return d;
}

/** The chat from the person's side: signed in, or a visitor. */
@ApiTags('support')
@Controller('support/chats')
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Public() @Post() @HttpCode(200) @RateLimit(10, 3600)
  start(@OptionalAuth() a: AuthContext | undefined, @Req() req: Request, @ZBody(supportStartBody) b: z.infer<typeof supportStartBody>) {
    return this.support.start(who(a, req, b.guestSecret), b);
  }

  @Public() @Get('current')
  current(@OptionalAuth() a: AuthContext | undefined, @Req() req: Request) {
    return this.support.current(who(a, req));
  }

  @Public() @Get(':id')
  view(@OptionalAuth() a: AuthContext | undefined, @Req() req: Request, @Param('id') id: string, @QText('after', 40) after?: string) {
    return this.support.view(id, who(a, req), since(after));
  }

  @Public() @Post(':id/messages') @HttpCode(200) @RateLimit(30, 60)
  say(@OptionalAuth() a: AuthContext | undefined, @Req() req: Request, @Param('id') id: string, @ZBody(supportMessageBody) b: z.infer<typeof supportMessageBody>) {
    return this.support.say(id, who(a, req, b.guestSecret), b.body);
  }

  @Public() @Post(':id/handoff') @HttpCode(200) @RateLimit(10, 3600)
  handoff(@OptionalAuth() a: AuthContext | undefined, @Req() req: Request, @Param('id') id: string, @ZBody(supportGuestBody) b: z.infer<typeof supportGuestBody>) {
    return this.support.handoff(id, who(a, req, b.guestSecret));
  }

  @Public() @Post(':id/close') @HttpCode(200)
  close(@OptionalAuth() a: AuthContext | undefined, @Req() req: Request, @Param('id') id: string, @ZBody(supportGuestBody) b: z.infer<typeof supportGuestBody>) {
    return this.support.close(id, who(a, req, b.guestSecret));
  }

  @Public() @Post(':id/rating') @HttpCode(200)
  rate(@OptionalAuth() a: AuthContext | undefined, @Req() req: Request, @Param('id') id: string, @ZBody(supportRateBody) b: z.infer<typeof supportRateBody>) {
    return this.support.rate(id, who(a, req, b.guestSecret), b.rating);
  }
}

/** The team's console: the queue, the chat, taking it, answering, handing it on, closing it. */
@ApiTags('admin')
@Controller('admin/support')
@RequirePermission('admin.access', 'admin.support.chat')
export class AdminSupportController {
  constructor(private readonly support: SupportService) {}

  @Get('chats')
  queue(@Auth() a: AuthContext, @QText('status', 10) status?: string) {
    return this.support.queue(a.user.id, status);
  }

  @Get('stats')
  stats() {
    return this.support.stats();
  }

  @Get('chats/:id')
  view(@Param('id') id: string) {
    return this.support.staffView(id);
  }

  @Post('chats/:id/accept') @HttpCode(200)
  accept(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.support.accept(id, a.user.id, a.permissions.has('admin.support.dispatch'));
  }

  @Post('chats/:id/messages') @HttpCode(200) @RateLimit(120, 60)
  say(@Auth() a: AuthContext, @Param('id') id: string, @ZBody(supportMessageBody) b: z.infer<typeof supportMessageBody>) {
    return this.support.agentSay(id, a.user.id, b.body, a.permissions.has('admin.support.dispatch'));
  }

  @Post('chats/:id/close') @HttpCode(200)
  close(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.support.staffClose(id, a.user.id);
  }

  @Get('agents') @RequirePermission('admin.support.dispatch')
  agents() {
    return this.support.agents();
  }

  @Post('chats/:id/assign') @HttpCode(200) @RequirePermission('admin.support.dispatch')
  assign(@Auth() a: AuthContext, @Param('id') id: string, @ZBody(supportAssignBody) b: z.infer<typeof supportAssignBody>) {
    return this.support.assign(id, a.user.id, b.agentId);
  }
}
