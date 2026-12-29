import { Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsInt, IsISO8601, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Actor, CurrentActor } from '../../common/actor/actor';
import { HistoryService } from './history.service';
import { RestoreService } from './restore.service';

export class ListHistoryDto {
  @IsOptional()
  @IsIn(['content', 'property', 'news'])
  entity?: string;

  /** A section's name, or a property's or post's id. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  key?: string;

  @IsOptional()
  @IsIn(['create', 'update', 'delete', 'link', 'restore'])
  action?: string;

  /** Only changes before this moment: the last one shown, for the next page. */
  @IsOptional()
  @IsISO8601()
  before?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

@ApiTags('History (admin)')
@ApiBearerAuth()
@Controller('admin/history')
export class HistoryController {
  constructor(
    private history: HistoryService,
    private restores: RestoreService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Changes to pages, properties and news, newest first' })
  list(@Query() query: ListHistoryDto) {
    return this.history.list(query);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Put an item back to how it was before this change' })
  restore(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor: Actor) {
    return this.restores.restore(id, actor);
  }
}
