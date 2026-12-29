import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { isFromThisMachine, isTrackerAdminRequest } from '../actor/tracker-admin';

/**
 * The per-visitor limits, not applied to Prime Tracker's edits.
 *
 * Every editor's request arrives from this one machine, so a per-address limit
 * would count all of them as one visitor, and uploading a set of photographs would
 * run into it. The tracker limits each signed-in person itself. Both conditions are
 * needed: the header alone could be sent by anyone.
 */
@Injectable()
export class VisitorThrottlerGuard extends ThrottlerGuard {
  protected async shouldSkip(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    return isTrackerAdminRequest(req) && isFromThisMachine(req);
  }
}
