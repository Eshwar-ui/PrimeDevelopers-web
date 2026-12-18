import { Module } from '@nestjs/common';
import { ImageController } from './image.controller';
import { ImageVariants } from './image-variants';
import { MediaStorage } from './media-storage';

@Module({
  controllers: [ImageController],
  providers: [MediaStorage, ImageVariants],
  exports: [MediaStorage, ImageVariants],
})
export class MediaModule {}
