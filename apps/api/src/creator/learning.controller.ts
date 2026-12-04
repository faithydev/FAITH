import { Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { courseOrgBody, lessonBeatBody, quizAttemptBody, quizBody } from '@faith/validators';
import type { z } from 'zod';
import { Auth, AuthContext, RequirePermission } from '../auth/context';
import { RateLimit } from '../core/rate-limit';
import { ZBody } from '../core/zod';
import { LearningService } from './learning.service';

@ApiTags('creator')
@Controller()
export class LearningController {
  constructor(private readonly learning: LearningService) {}

  @Get('lessons/:id/quiz')
  quiz(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.learning.quiz(id, a.user.id);
  }

  @Put('lessons/:id/quiz') @RequirePermission('course.manage')
  saveQuiz(@Auth() a: AuthContext, @Param('id') id: string, @ZBody(quizBody) b: z.infer<typeof quizBody>) {
    return this.learning.saveQuiz(id, a.user.id, b);
  }

  @Delete('lessons/:id/quiz') @RequirePermission('course.manage')
  deleteQuiz(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.learning.deleteQuiz(id, a.user.id);
  }

  @Post('lessons/:id/quiz/attempts') @HttpCode(200) @RateLimit(30, 3600)
  attempt(@Auth() a: AuthContext, @Param('id') id: string, @ZBody(quizAttemptBody) b: z.infer<typeof quizAttemptBody>) {
    return this.learning.attempt(id, a.user.id, b);
  }

  /** The player's heartbeat while a lesson plays. */
  @Post('lessons/:id/beat') @HttpCode(200) @RateLimit(240, 600)
  beat(@Auth() a: AuthContext, @Param('id') id: string, @ZBody(lessonBeatBody) b: z.infer<typeof lessonBeatBody>) {
    return this.learning.beat(id, a.user.id, b);
  }

  @Get('lessons/:id/position')
  position(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.learning.position(id, a.user.id);
  }

  @Get('creator/courses/:id/analytics')
  analytics(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.learning.analytics(id, a.user.id);
  }

  @Put('creator/courses/:id/org') @RequirePermission('course.manage')
  setOrg(@Auth() a: AuthContext, @Param('id') id: string, @ZBody(courseOrgBody) b: z.infer<typeof courseOrgBody>) {
    return this.learning.setCourseOrg(id, a.user.id, b);
  }
}
