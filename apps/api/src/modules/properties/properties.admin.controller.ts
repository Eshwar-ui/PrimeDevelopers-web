import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { PropertiesService } from './properties.service';
import { CreatePropertyDto, TrackerLinkDto, UpdatePropertyDto } from './dto/property.dto';
import { assertSafeUrls } from '../../common/validators/safe-urls';
import { Actor, CurrentActor } from '../../common/actor/actor';
import { toEditorProperty } from './editor-view';

/** Links in a property must be safe to put in an href (security audit L1). */
const checkLinks = (dto: { image?: string; gallery?: string[]; detail?: Record<string, unknown> }) =>
  assertSafeUrls({ image: dto.image, images: dto.gallery, detail: dto.detail }, 'this property');

/**
 * The whole row for someone who may see everything in it; otherwise the row
 * without what the public site withholds (editor-view.ts). Every response with a
 * `detail` in it goes through here.
 */
const viewFor = <T extends Record<string, any>>(actor: Actor | undefined, property: T): T =>
  actor && !actor.manage ? toEditorProperty(property) : property;

@ApiTags('Properties (admin)')
@ApiBearerAuth()
@Controller('admin/properties')
export class PropertiesAdminController {
  constructor(private properties: PropertiesService) {}

  @Get()
  @ApiOperation({ summary: 'All properties, including unpublished drafts' })
  async findAll(@CurrentActor() actor?: Actor) {
    return (await this.properties.findAll(true)).map((property) => viewFor(actor, property));
  }

  @Get(':slug')
  @ApiOperation({ summary: 'One property by slug, published or not' })
  async findOne(@Param('slug') slug: string, @CurrentActor() actor?: Actor) {
    return viewFor(actor, await this.properties.findBySlug(slug, true));
  }

  @Post()
  @ApiOperation({ summary: 'Create a property' })
  async create(@Body() dto: CreatePropertyDto, @CurrentActor() actor?: Actor) {
    checkLinks(dto);
    return viewFor(actor, await this.properties.create(dto as unknown as Prisma.PropertyCreateInput, actor));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a property (409 when expectedUpdatedAt is stale)' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePropertyDto,
    @CurrentActor() actor?: Actor,
  ) {
    checkLinks(dto);
    const { expectedUpdatedAt, ...data } = dto;
    return viewFor(actor, await this.properties.update(id, data as unknown as Prisma.PropertyUpdateInput, expectedUpdatedAt, actor));
  }

  @Put(':id/tracker-link')
  @ApiOperation({ summary: 'Link the property to a Prime Tracker project (null unlinks); the sync only updates linked properties' })
  linkTracker(@Param('id', ParseUUIDPipe) id: string, @Body() dto: TrackerLinkDto, @CurrentActor() actor?: Actor) {
    return this.properties.setTrackerLink(id, dto.trackerProjectId, actor);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a property' })
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor?: Actor) {
    return this.properties.remove(id, actor);
  }
}
