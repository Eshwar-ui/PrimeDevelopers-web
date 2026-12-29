import { Global, Module } from '@nestjs/common';
import { HistoryController } from './history.controller';
import { HistoryService } from './history.service';
import { RestoreService } from './restore.service';

/** Global: every module that saves something records what it replaced. */
@Global()
@Module({
  controllers: [HistoryController],
  providers: [HistoryService, RestoreService],
  exports: [HistoryService],
})
export class HistoryModule {}
