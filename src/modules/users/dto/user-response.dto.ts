import { ApiProperty } from '@nestjs/swagger';
import { Role, UserStatus } from '../../../common/enums';
import { Membership, Profile, UserDocument } from '../schemas/user.schema';

export class UserResponseDto {
  id: string;
  email: string;
  @ApiProperty({ enum: Role })
  role: Role;
  firstName: string;
  lastName: string;
  phone?: string;
  avatarUrl?: string;
  @ApiProperty({ enum: UserStatus })
  status: UserStatus;
  @ApiProperty({ type: Object })
  profile: Profile;
  @ApiProperty({ type: Object })
  membership: Membership;
  createdAt?: Date;
}

export class UserListResponseDto {
  items: UserResponseDto[];
  total: number;
  page: number;
  limit: number;
}

/** Datos públicos del usuario: nunca incluye contraseña ni sesiones. */
export function toUserResponse(user: UserDocument): UserResponseDto {
  const o = user.toObject();
  return {
    id: user._id.toString(),
    email: o.email,
    role: o.role,
    firstName: o.firstName,
    lastName: o.lastName,
    phone: o.phone,
    avatarUrl: o.avatarUrl,
    status: o.status,
    profile: o.profile,
    membership: o.membership,
    createdAt: o.createdAt,
  };
}
