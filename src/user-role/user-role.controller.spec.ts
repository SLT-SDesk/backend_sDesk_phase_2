import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { UserRoleController } from './user-role.controller';
import { UserRoleService } from './user-role.service';
import { UserRoleEnum } from './entities/user-role.entity';

describe('UserRoleController', () => {
  let controller: UserRoleController;
  const mockUserRoleService = {
    assignRole: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UserRoleController],
      providers: [
        {
          provide: UserRoleService,
          useValue: mockUserRoleService,
        },
      ],
    }).compile();

    controller = module.get<UserRoleController>(UserRoleController);
    jest.clearAllMocks();
  });

  it('rejects empty serviceNumber with BadRequestException', async () => {
    await expect(
      controller.assignRole('  ', UserRoleEnum.ADMIN),
    ).rejects.toThrow(BadRequestException);
    expect(mockUserRoleService.assignRole).not.toHaveBeenCalled();
  });

  it('rejects invalid role with BadRequestException', async () => {
    await expect(
      controller.assignRole('010067', 'invalidRole' as UserRoleEnum),
    ).rejects.toThrow(BadRequestException);
    expect(mockUserRoleService.assignRole).not.toHaveBeenCalled();
  });

  it('propagates ConflictException from UserRoleService', async () => {
    mockUserRoleService.assignRole.mockRejectedValue(
      new ConflictException('Already a Technician'),
    );

    await expect(
      controller.assignRole('010067', UserRoleEnum.ADMIN),
    ).rejects.toThrow(ConflictException);
  });

  it('assigns valid role via UserRoleService', async () => {
    const saved = { serviceNum: '010067', role: UserRoleEnum.ADMIN };
    mockUserRoleService.assignRole.mockResolvedValue(saved);

    await expect(
      controller.assignRole('010067', UserRoleEnum.ADMIN),
    ).resolves.toEqual(saved);
    expect(mockUserRoleService.assignRole).toHaveBeenCalledWith(
      '010067',
      UserRoleEnum.ADMIN,
    );
  });
});
