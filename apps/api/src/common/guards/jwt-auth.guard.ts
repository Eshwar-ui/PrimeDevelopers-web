import { Injectable, ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { TrackerAdminAuth, TrackerRequest, isTrackerAdminRequest } from '../actor/tracker-admin';

/**
 * Global authentication guard. Registered as APP_GUARD in AppModule so every
 * route requires a valid access token unless it is marked @Public().
 *
 * An edit signed by Prime Tracker is admitted in place of a token, on the same
 * routes, so one set of handlers and checks serves both.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(
    private reflector: Reflector,
    private tracker: TrackerAdminAuth,
  ) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<TrackerRequest>();
    if (isTrackerAdminRequest(req)) {
      req.trackerActor = this.tracker.authenticate(req);
      return true;
    }
    return super.canActivate(context);
  }
}
