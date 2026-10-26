import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, Matches } from 'class-validator';

export class UpdateStorefrontDto {
  /** Store address: lowercase letters, digits and dashes, 3 to 50 characters. */
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsString()
  @Matches(/^[a-z0-9](?:[a-z0-9-]{1,48})[a-z0-9]$/, {
    message: 'The address can only use letters, numbers and dashes (3 to 50 characters).',
  })
  @Matches(/^(?!.*--)/, { message: 'The address cannot contain two dashes in a row.' })
  slug?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class StorefrontQueryDto {
  @IsUUID()
  storeId: string;
}
