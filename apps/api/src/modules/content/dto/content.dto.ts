import { IsDefined, IsISO8601, IsObject, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateContentDto {
  /**
   * Deliberately unvalidated beyond "is an object". Each section's payload is
   * shaped by its own admin editor and the shapes differ per section; pinning
   * them down here would mean a DTO per section that has to be kept in step
   * with the frontend editors. The column is jsonb — Postgres accepts any of
   * it, and only the admin UI reads it back.
   */
  @ApiProperty({ type: Object })
  @IsDefined()
  @IsObject()
  data!: Record<string, unknown>;

  /**
   * The version this edit started from (GET /admin/content/versions), or null for a
   * section that had never been saved. When sent, a section changed since answers 409.
   */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsISO8601()
  expectedUpdatedAt?: string | null;
}
