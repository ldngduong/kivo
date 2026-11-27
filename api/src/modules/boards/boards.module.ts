import { Module } from '@nestjs/common';
import { BoardsController } from './boards.controller.js';
import { ColumnsController } from './columns.controller.js';
import { BoardsRepository } from './boards.repository.js';
import { BoardsService } from './boards.service.js';

@Module({
  controllers: [BoardsController, ColumnsController],
  providers: [BoardsService, BoardsRepository],
  exports: [BoardsService, BoardsRepository],
})
export class BoardsModule {}
