import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class MembersQueryDto {
  @IsUUID()
  storeId: string;
}

export class InviteMemberDto {
  @IsUUID()
  storeId: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  email: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  firstName?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  lastName?: string;

  /** Language of the invitation email (the owner's dashboard language). */
  @IsOptional()
  @IsIn(['en', 'fr', 'ar'])
  language?: 'en' | 'fr' | 'ar';
}

export class ResendInvitationDto {
  @IsOptional()
  @IsIn(['en', 'fr', 'ar'])
  language?: 'en' | 'fr' | 'ar';
}

export class UpdateMemberDto {
  @IsBoolean()
  isActive: boolean;
}

export class AcceptInvitationDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  firstName: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  lastName: string;

  @IsString()
  @MinLength(8)
  @MaxLength(100)
  password: string;
}
