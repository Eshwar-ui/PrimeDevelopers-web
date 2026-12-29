import { Module } from '@nestjs/common';
import { ContentService } from './content.service';
import { ContentController } from './content.controller';
import { ContentAdminController } from './content.admin.controller';
import { BuiltInContent } from './built-in-content';
import { MediaModule } from '../media/media.module';

@Module({
  imports: [MediaModule],
  controllers: [ContentController, ContentAdminController],
  providers: [ContentService, BuiltInContent],
})
export class ContentModule {}
