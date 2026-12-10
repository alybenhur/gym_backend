import { Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators';
import { Role } from '../../common/enums';
import { MediaService, UploadSignature } from './media.service';

@ApiTags('media')
@ApiBearerAuth()
@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  /** Firma para subir la animación de un ejercicio directo a Cloudinary (administrador) */
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  @Post('exercise-animation/signature')
  signExerciseAnimation(): UploadSignature {
    return this.media.signVideoUpload();
  }
}
