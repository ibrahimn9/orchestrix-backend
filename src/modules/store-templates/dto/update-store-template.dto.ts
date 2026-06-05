import { PartialType } from '@nestjs/mapped-types';
import { CreateStoreTemplateDto } from './create-store-template.dto';

export class UpdateStoreTemplateDto extends PartialType(CreateStoreTemplateDto) {}
