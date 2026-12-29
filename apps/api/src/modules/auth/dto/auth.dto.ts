import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({ example: 'admin@primedevelopers.com' })
  @IsEmail()
  email!: string;

  @ApiProperty()
  @IsString()
  @MinLength(8)
  password!: string;

  /** Only for an admin who turned phone codes on; asked for once the password is right. */
  @ApiPropertyOptional({ example: '123456' })
  @IsOptional()
  @Matches(/^\d{6}$/, { message: 'The code is 6 digits' })
  code?: string;
}

export class DisableTwoStepDto {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  password!: string;

  @ApiProperty({ example: '123456' })
  @Matches(/^\d{6}$/, { message: 'The code is 6 digits' })
  code!: string;
}

export class EnableTwoStepDto extends DisableTwoStepDto {
  @ApiProperty({ description: 'The key from two-step/start' })
  @Matches(/^[A-Z2-7]{32}$/, { message: 'Start again to get a new key' })
  secret!: string;
}

/**
 * Optional because, with REFRESH_COOKIE=true, the token travels in an HttpOnly cookie
 * instead and the body is empty (see refresh-cookie.ts).
 */
export class RefreshDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  refreshToken?: string;
}
