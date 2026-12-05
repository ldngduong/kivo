import { Global, Module } from '@nestjs/common';
import { BookmarksModule } from '../bookmarks/bookmarks.module.js';
import { CaptureController } from './capture.controller.js';
import { TokensController } from './tokens.controller.js';
import { TokensService } from './tokens.service.js';

@Global()
@Module({
  imports: [BookmarksModule],
  controllers: [TokensController, CaptureController],
  providers: [TokensService],
  exports: [TokensService],
})
export class TokensModule {}
