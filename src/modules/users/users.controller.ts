import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators';
import { Role } from '../../common/enums';
import { appError } from '../../common/errors';
import { ParseObjectIdPipe } from '../../common/pipes';
import type { AuthUser } from '../../common/types';
import {
  toUserResponse,
  UserListResponseDto,
  UserResponseDto,
} from './dto/user-response.dto';
import {
  AdminUpdateUserDto,
  ListUsersQueryDto,
  UpdateMeDto,
  UpdateProfileDto,
} from './dto/update-user.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  /** Datos del usuario autenticado */
  @Get('me')
  async me(@CurrentUser() user: AuthUser): Promise<UserResponseDto> {
    const found = await this.users.findById(user.id);
    if (!found) {
      throw appError(
        HttpStatus.NOT_FOUND,
        'USER_NOT_FOUND',
        'Usuario no encontrado',
      );
    }
    return toUserResponse(found);
  }

  /** Actualiza nombre, teléfono o foto */
  @Patch('me')
  async updateMe(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateMeDto,
  ): Promise<UserResponseDto> {
    return toUserResponse(await this.users.updateMe(user.id, dto));
  }

  /** Actualiza los datos físicos (onboarding) */
  @Patch('me/profile')
  async updateProfile(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<UserResponseDto> {
    return toUserResponse(await this.users.updateProfile(user.id, dto));
  }

  /** Lista de usuarios con búsqueda y filtros (administrador y recepción) */
  @Roles(Role.ADMIN, Role.RECEPTION)
  @Get()
  async list(@Query() query: ListUsersQueryDto): Promise<UserListResponseDto> {
    const page = await this.users.list(query);
    return { ...page, items: page.items.map(toUserResponse) };
  }

  /** Detalle de un usuario (administrador y recepción) */
  @Roles(Role.ADMIN, Role.RECEPTION)
  @Get(':id')
  async findOne(
    @Param('id', ParseObjectIdPipe) id: string,
  ): Promise<UserResponseDto> {
    const found = await this.users.findById(id);
    if (!found) {
      throw appError(
        HttpStatus.NOT_FOUND,
        'USER_NOT_FOUND',
        'Usuario no encontrado',
      );
    }
    return toUserResponse(found);
  }

  /** Cambia el rol o bloquea/activa una cuenta (administrador) */
  @Roles(Role.ADMIN)
  @Patch(':id')
  async adminUpdate(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: AdminUpdateUserDto,
  ): Promise<UserResponseDto> {
    if (id === admin.id) {
      throw appError(
        HttpStatus.BAD_REQUEST,
        'CANNOT_MODIFY_SELF',
        'No puedes cambiar tu propio rol o estado',
      );
    }
    return toUserResponse(await this.users.adminUpdate(id, dto));
  }
}
