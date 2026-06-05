import { IsObject } from 'class-validator';

export class UpdatePreviewDto {
  // Latest config to push into the live preview cache.
  @IsObject()
  config: any;
}
