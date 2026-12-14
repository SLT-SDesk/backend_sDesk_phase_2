import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { UserRoleService } from './user-role.service';
import { UserRole, UserRoleEnum } from './entities/user-role.entity';
import { TeamAdmin } from '../teamadmin/entities/teamadmin.entity';
import { Technician } from '../technician/entities/technician.entity';

describe('UserRoleService', () => {
  let service: UserRoleService;

  const mockUserRoleRepo = {
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    delete: jest.fn(),
  };

  const mockTeamAdminRepo = {
    findOne: jest.fn(),
  };

  const mockTechnicianRepo = {
    findOne: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserRoleService,
        { provide: getRepositoryToken(UserRole), useValue: mockUserRoleRepo },
        { provide: getRepositoryToken(TeamAdmin), useValue: mockTeamAdminRepo },
        {
          provide: getRepositoryToken(Technician),
          useValue: mockTechnicianRepo,
        },
      ],
    }).compile();

    service = module.get<UserRoleService>(UserRoleService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getRoleByServiceNum', () => {
    it('returns stored role when record exists', async () => {
      mockUserRoleRepo.findOne.mockResolvedValue({
        serviceNum: '010067',
        role: UserRoleEnum.ADMIN,
      });

      await expect(service.getRoleByServiceNum('010067')).resolves.toBe(
        UserRoleEnum.ADMIN,
      );
    });

    it('defaults to USER when no record exists', async () => {
      mockUserRoleRepo.findOne.mockResolvedValue(null);

      await expect(service.getRoleByServiceNum('010067')).resolves.toBe(
        UserRoleEnum.USER,
      );
    });
  });

  describe('ensureCanAssignRole', () => {
    it('throws BadRequestException for empty service number', async () => {
      await expect(
        service.ensureCanAssignRole('   ', UserRoleEnum.ADMIN),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws ConflictException when assigning ADMIN to an existing Technician', async () => {
      mockTechnicianRepo.findOne.mockResolvedValue({ serviceNum: '010067' });

      await expect(
        service.ensureCanAssignRole('010067', UserRoleEnum.ADMIN),
      ).rejects.toThrow(ConflictException);
    });

    it('throws ConflictException when assigning TECHNICIAN to an existing TeamAdmin', async () => {
      mockTeamAdminRepo.findOne.mockResolvedValue({ serviceNumber: '010067' });

      await expect(
        service.ensureCanAssignRole('010067', UserRoleEnum.TECHNICIAN),
      ).rejects.toThrow(ConflictException);
    });

    it('throws ConflictException when assigning USER while still registered as Technician or TeamAdmin', async () => {
      mockTechnicianRepo.findOne.mockResolvedValue({ serviceNum: '010067' });
      await expect(
        service.ensureCanAssignRole('010067', UserRoleEnum.USER),
      ).rejects.toThrow(ConflictException);

      mockTechnicianRepo.findOne.mockResolvedValue(null);
      mockTeamAdminRepo.findOne.mockResolvedValue({ serviceNumber: '010067' });
      await expect(
        service.ensureCanAssignRole('010067', UserRoleEnum.USER),
      ).rejects.toThrow(ConflictException);
    });

    it('throws ConflictException when user already holds a different elevated role in user_roles', async () => {
      mockTechnicianRepo.findOne.mockResolvedValue(null);
      mockTeamAdminRepo.findOne.mockResolvedValue(null);
      mockUserRoleRepo.findOne.mockResolvedValue({
        serviceNum: '010472',
        role: UserRoleEnum.SUPERADMIN,
      });

      await expect(
        service.ensureCanAssignRole('010472', UserRoleEnum.TECHNICIAN),
      ).rejects.toThrow(ConflictException);
    });

    it('allows assigning TECHNICIAN when user is currently USER and not a TeamAdmin', async () => {
      mockTeamAdminRepo.findOne.mockResolvedValue(null);
      mockUserRoleRepo.findOne.mockResolvedValue({
        serviceNum: '010067',
        role: UserRoleEnum.USER,
      });

      await expect(
        service.ensureCanAssignRole('010067', UserRoleEnum.TECHNICIAN),
      ).resolves.toBeUndefined();
    });

    it('allows revoking SUPERADMIN back to USER when not in technicians or team_admins', async () => {
      mockTechnicianRepo.findOne.mockResolvedValue(null);
      mockTeamAdminRepo.findOne.mockResolvedValue(null);
      mockUserRoleRepo.findOne.mockResolvedValue({
        serviceNum: '010472',
        role: UserRoleEnum.SUPERADMIN,
      });

      await expect(
        service.ensureCanAssignRole('010472', UserRoleEnum.USER),
      ).resolves.toBeUndefined();
    });
  });

  describe('assignRole', () => {
    it('trims serviceNum and saves new role when no conflicts exist', async () => {
      mockTeamAdminRepo.findOne.mockResolvedValue(null);
      mockUserRoleRepo.findOne.mockResolvedValue(null);
      const created = { serviceNum: '010067', role: UserRoleEnum.TECHNICIAN };
      mockUserRoleRepo.create.mockReturnValue(created);
      mockUserRoleRepo.save.mockResolvedValue(created);

      const result = await service.assignRole(
        ' 010067 ',
        UserRoleEnum.TECHNICIAN,
      );

      expect(mockUserRoleRepo.create).toHaveBeenCalledWith({
        serviceNum: '010067',
        role: UserRoleEnum.TECHNICIAN,
      });
      expect(mockUserRoleRepo.save).toHaveBeenCalledWith(created);
      expect(result).toEqual(created);
    });

    it('does not save when a conflict exists', async () => {
      mockTechnicianRepo.findOne.mockResolvedValue({ serviceNum: '010067' });

      await expect(
        service.assignRole('010067', UserRoleEnum.ADMIN),
      ).rejects.toThrow(ConflictException);
      expect(mockUserRoleRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('syncRoleAfterProfileRemoval', () => {
    it('restores ADMIN in user_roles when Technician is removed but legacy TeamAdmin exists', async () => {
      mockTeamAdminRepo.findOne.mockResolvedValue({ serviceNumber: '010067' });
      const existingRole = {
        serviceNum: '010067',
        role: UserRoleEnum.TECHNICIAN,
      };
      mockUserRoleRepo.findOne.mockResolvedValue(existingRole);
      mockUserRoleRepo.save.mockResolvedValue({
        serviceNum: '010067',
        role: UserRoleEnum.ADMIN,
      });

      await service.syncRoleAfterProfileRemoval(
        '010067',
        UserRoleEnum.TECHNICIAN,
      );

      expect(mockUserRoleRepo.save).toHaveBeenCalledWith({
        serviceNum: '010067',
        role: UserRoleEnum.ADMIN,
      });
      expect(mockUserRoleRepo.delete).not.toHaveBeenCalled();
    });

    it('restores TECHNICIAN in user_roles when TeamAdmin is removed but legacy Technician exists', async () => {
      mockTechnicianRepo.findOne.mockResolvedValue({ serviceNum: '010067' });
      const existingRole = { serviceNum: '010067', role: UserRoleEnum.ADMIN };
      mockUserRoleRepo.findOne.mockResolvedValue(existingRole);
      mockUserRoleRepo.save.mockResolvedValue({
        serviceNum: '010067',
        role: UserRoleEnum.TECHNICIAN,
      });

      await service.syncRoleAfterProfileRemoval('010067', UserRoleEnum.ADMIN);

      expect(mockUserRoleRepo.save).toHaveBeenCalledWith({
        serviceNum: '010067',
        role: UserRoleEnum.TECHNICIAN,
      });
      expect(mockUserRoleRepo.delete).not.toHaveBeenCalled();
    });

    it('deletes user_roles entry when no profile remains in the other table', async () => {
      mockTeamAdminRepo.findOne.mockResolvedValue(null);
      mockUserRoleRepo.findOne.mockResolvedValue({
        serviceNum: '010067',
        role: UserRoleEnum.TECHNICIAN,
      });

      await service.syncRoleAfterProfileRemoval(
        '010067',
        UserRoleEnum.TECHNICIAN,
      );

      expect(mockUserRoleRepo.delete).toHaveBeenCalledWith({
        serviceNum: '010067',
      });
    });

    it('does not delete user_roles entry if stored role does not match removedRole', async () => {
      mockTechnicianRepo.findOne.mockResolvedValue(null);
      mockUserRoleRepo.findOne.mockResolvedValue({
        serviceNum: '010472',
        role: UserRoleEnum.SUPERADMIN,
      });

      await service.syncRoleAfterProfileRemoval('010472', UserRoleEnum.ADMIN);

      expect(mockUserRoleRepo.delete).not.toHaveBeenCalled();
    });
  });
});
