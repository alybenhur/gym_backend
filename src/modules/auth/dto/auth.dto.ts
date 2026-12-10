import { Transform } from 'class-transformer';
import {
  Equals,
  IsEmail,
  IsJWT,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { UserResponseDto } from '../../users/dto/user-response.dto';
import { PHONE_PATTERN } from '../../users/dto/update-user.dto';

const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class RegisterDto {
  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(120)
  email: string;

  /** Mínimo 8 caracteres, con al menos una letra y un número */
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  @Matches(/(?=.*[A-Za-z])(?=.*\d)/, {
    message: 'password must contain at least one letter and one number',
  })
  password: string;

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

  /** Celular, solo dígitos y opcionalmente el prefijo + */
  @Transform(trim)
  @Matches(PHONE_PATTERN)
  phone: string;

  /** Debe ser true: acepta términos y política de tratamiento de datos */
  @Equals(true)
  acceptTerms: boolean;
}

export class LoginDto {
  @Transform(normalizeEmail)
  @IsEmail()
  email: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(72)
  password: string;
}

export class RefreshDto {
  @IsJWT()
  refreshToken: string;
}

export class AuthResponseDto {
  accessToken: string;
  refreshToken: string;
  /** Segundos de vigencia del accessToken */
  expiresIn: number;
  user: UserResponseDto;
}
