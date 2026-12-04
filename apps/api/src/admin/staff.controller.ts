import { Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { launchResetBody, staffInviteBody } from '@faith/validators';
import type { z } from 'zod';
import { Auth, AuthContext, ClientIp, RequirePermission, RequireRecentAuth } from '../auth/context';
import { RateLimit } from '../core/rate-limit';
import { ZBody } from '../core/zod';
import { StaffService } from './staff.service';

/** The founder and super admins run the team; the launch reset is the founder's alone (checked on every call). */
@ApiTags('admin')
@Controller('admin/staff')
@RequirePermission('admin.access', 'admin.staff.invite')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get('invites')
  invites(@Auth() a: AuthContext) {
    return this.staff.invites(a);
  }

  @Post('invites') @HttpCode(200) @RequireRecentAuth()
  invite(@Auth() a: AuthContext, @ZBody(staffInviteBody) b: z.infer<typeof staffInviteBody>) {
    return this.staff.invite(a, b);
  }

  @Delete('invites/:id') @RequireRecentAuth()
  remove(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.staff.removeInvite(a, id);
  }

  @Get('launch-reset') @RequirePermission('admin.launch.reset')
  preview(@Auth() a: AuthContext) {
    return this.staff.resetPreview(a);
  }

  /** Irreversible except from the backup it writes first: fresh sign-in, the typed phrase, and a confirm. */
  @Post('launch-reset') @HttpCode(200) @RequirePermission('admin.launch.reset') @RequireRecentAuth(15) @RateLimit(2, 3600)
  reset(@Auth() a: AuthContext, @ZBody(launchResetBody) b: z.infer<typeof launchResetBody>, @ClientIp() ip?: string) {
    return this.staff.reset(a, b, ip);
  }
}
