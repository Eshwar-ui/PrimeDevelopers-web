import { Controller, Get, Header } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ContentService } from './content.service';
import { BuiltInContent } from './built-in-content';

@ApiTags('Content (admin)')
@ApiBearerAuth()
@Controller('admin/content')
export class ContentAdminController {
  constructor(
    private content: ContentService,
    private builtIn: BuiltInContent,
  ) {}

  /**
   * Every section with its drafts, for the editor. The admin's save path reads this
   * immediately before writing a section back whole (admin/capStore.js,
   * admin/sectionStore.js), so it must never be served from a cache, and it must
   * include drafts — reading the public copy there would delete them on save.
   */
  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'All site content, including unpublished drafts' })
  findAll() {
    return this.content.findAll(true);
  }

  @Get('versions')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'When each stored section was last saved' })
  versions() {
    return this.content.versions();
  }

  /**
   * The text the site ships with, which it shows for anything not stored. An editor
   * outside the website's own code needs it from here: from a copy of its own it
   * would save old wording over new the day the two differ.
   */
  @Get('built-in')
  @ApiOperation({ summary: "The site's built-in text, per section" })
  builtInText() {
    return this.builtIn.all();
  }
}
