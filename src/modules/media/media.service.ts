import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { appError } from '../../common/errors';

export class UploadSignature {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  /** Adonde la app envía el archivo (multipart/form-data) */
  uploadUrl: string;
}

/**
 * Cloudinary: firma subidas directas desde la app (el archivo no pasa por la API)
 * y arma las URLs optimizadas de los videos.
 */
@Injectable()
export class MediaService {
  private readonly cloudName: string;
  private readonly apiKey: string;
  private readonly apiSecret: string;
  readonly folder: string;

  constructor(config: ConfigService) {
    this.cloudName = config.get<string>('CLOUDINARY_CLOUD_NAME') ?? '';
    this.apiKey = config.get<string>('CLOUDINARY_API_KEY') ?? '';
    this.apiSecret = config.get<string>('CLOUDINARY_API_SECRET') ?? '';
    this.folder = config.get<string>('CLOUDINARY_FOLDER') ?? 'gym';
  }

  get isConfigured(): boolean {
    return !!(this.cloudName && this.apiKey && this.apiSecret);
  }

  /** Carpeta donde van las animaciones de ejercicios. */
  get exerciseFolder(): string {
    return `${this.folder}/exercises`;
  }

  /**
   * Firma una subida de video. Solo se firman la carpeta y la hora, así que
   * con esta firma no se puede subir a otra carpeta; vence a la hora (Cloudinary).
   */
  signVideoUpload(folder = this.exerciseFolder): UploadSignature {
    this.assertConfigured();
    const timestamp = Math.floor(Date.now() / 1000);
    const toSign = `folder=${folder}&timestamp=${timestamp}`;
    const signature = createHash('sha1')
      .update(toSign + this.apiSecret)
      .digest('hex');
    return {
      cloudName: this.cloudName,
      apiKey: this.apiKey,
      timestamp,
      signature,
      folder,
      uploadUrl: `https://api.cloudinary.com/v1_1/${this.cloudName}/video/upload`,
    };
  }

  /** MP4 con calidad automática: liviano para reproducir en bucle. */
  videoUrl(publicId: string): string | undefined {
    if (!this.cloudName) return undefined;
    return `https://res.cloudinary.com/${this.cloudName}/video/upload/q_auto/${publicId}.mp4`;
  }

  /** Miniatura cuadrada tomada del primer segundo del video. */
  thumbnailUrl(publicId: string): string | undefined {
    if (!this.cloudName) return undefined;
    return `https://res.cloudinary.com/${this.cloudName}/video/upload/so_1,w_480,h_480,c_fill,q_auto/${publicId}.jpg`;
  }

  assertConfigured(): void {
    if (!this.isConfigured) {
      throw appError(
        HttpStatus.SERVICE_UNAVAILABLE,
        'MEDIA_NOT_CONFIGURED',
        'Cloudinary no está configurado en el servidor',
      );
    }
  }
}
