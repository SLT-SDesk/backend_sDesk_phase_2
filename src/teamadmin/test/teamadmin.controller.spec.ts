import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { TeamAdminController } from '../teamadmin.controller';
import { TeamAdminService } from '../teamadmin.service';
import { TeamAdmin } from '../entities/teamadmin.entity';
import { TeamAdminDto } from '../dto/teamadmin-dto';
import { UserRoleService } from '../../user-role/user-role.service';

describe('TeamAdminController', () => {
  let controller: TeamAdminController;
  let service: TeamAdminService;
  let mockUserRoleService: Partial<import('../../user-role/user-role.service').UserRoleService>;
  let loggerSpy: jest.SpyInstance;

  const mockTeamAdmin: TeamAdmin = {
    id: 'test-uuid-123',
    serviceNumber: 'SN001',
    userName: 'John Doe',
    contactNumber: 'TP001',
    designation: 'Senior Developer',
    email: 'john@example.com',
    active: true,
    assignAfterSignOff: false,
    teamId: 'team-123',
    teamName: 'Team Alpha',
    assignedAt: new Date('2024-01-01'),
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  };

  const mockTeamAdminDto: TeamAdminDto = {
    serviceNumber: 'SN001',
    userName: 'John Doe',
    contactNumber: 'TP001',
    designation: 'Senior Developer',
    email: 'john@example.com',
    active: true,
    assignAfterSignOff: false,
    teamId: 'team-123',
    teamName: 'Team Alpha',
  };

  const mockTeamAdminService = {
    createTeamAdmin: jest.fn(),
    findAllTeamAdmins: jest.fn(),
    updateTeamAdmin: jest.fn(),
    removeTeamAdmin: jest.fn(),
  };

  beforeAll(() => {
    loggerSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
  });

  afterAll(() => {
    loggerSpy.mockRestore();
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [TeamAdminController],
      providers: [
        {
          provide: TeamAdminService,
          useValue: mockTeamAdminService,
        },
        {
          provide: UserRoleService,
          useValue: { assignRole: jest.fn() },
        },
      ],
    }).compile();

    controller = module.get<TeamAdminController>(TeamAdminController);
    service = module.get<TeamAdminService>(TeamAdminService);
    mockUserRoleService = module.get<UserRoleService>(UserRoleService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // 1
  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('createTeamAdmin (Controller Method)', () => {

    //2
    it('should create a team admin successfully', async () => {
      mockTeamAdminService.createTeamAdmin.mockResolvedValue(mockTeamAdmin);
      const result = await controller.createTeamAdmin('team-123', mockTeamAdminDto);
      expect(mockTeamAdminService.createTeamAdmin).toHaveBeenCalledWith(
        mockTeamAdminDto,
        'team-123',
      );
      expect(mockUserRoleService.assignRole).toHaveBeenCalledWith(
        mockTeamAdminDto.serviceNumber,
        expect.any(String),
      );
      expect(result).toEqual(mockTeamAdmin);
    });

    //3
    it('should preserve ConflictException when service rejects duplicate role', async () => {
      const conflictError = new ConflictException('Already a Technician');
      mockTeamAdminService.createTeamAdmin.mockRejectedValue(conflictError);

      await expect(
        controller.createTeamAdmin('team-123', mockTeamAdminDto),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw HttpException when service fails', async () => {
      const error = new Error('Database error');
      mockTeamAdminService.createTeamAdmin.mockRejectedValue(error);
      await expect(
        controller.createTeamAdmin('team-123', mockTeamAdminDto),
      ).rejects.toThrow(HttpException);
      try {
        await controller.createTeamAdmin('team-123', mockTeamAdminDto);
      } catch (e) {
        const err = e as any;
        expect(err.getStatus()).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
        expect(err.message).toContain('Failed to create team admin');
      }
    });
  });

  //4
  describe('getAllTeamAdmins (Controller Method)', () => {
    it('should return all team admins', async () => {
      const teamAdmins = [mockTeamAdmin];
      mockTeamAdminService.findAllTeamAdmins.mockResolvedValue(teamAdmins);

      const result = await controller.getAllTeamAdmins();

      expect(mockTeamAdminService.findAllTeamAdmins).toHaveBeenCalled();
      expect(result).toEqual(teamAdmins);
    });

    //5
    it('should return empty array when no team admins found', async () => {
      mockTeamAdminService.findAllTeamAdmins.mockResolvedValue([]);

      const result = await controller.getAllTeamAdmins();

      expect(result).toEqual([]);
    });

    //6
    it('should throw HttpException when service fails', async () => {
      const error = new Error('Database error');
      mockTeamAdminService.findAllTeamAdmins.mockRejectedValue(error);

      await expect(controller.getAllTeamAdmins()).rejects.toThrow(
        HttpException,
      );

      try {
        await controller.getAllTeamAdmins();
      } catch (e) {
        const err = e as any;
        expect(err.getStatus()).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
        expect(err.message).toContain('Failed to retrieve team admins');
      }
    });
  });

  describe('updateTeamAdmin (Controller Method)', () => {
    const adminId = 'test-uuid-123';
    //7
    it('should update team admin successfully', async () => {
      const updatedAdmin = { ...mockTeamAdmin, userName: 'Updated Name' };
      mockTeamAdminService.updateTeamAdmin.mockResolvedValue(updatedAdmin);

      const result = await controller.updateTeamAdmin(
        adminId,
        mockTeamAdminDto,
      );

      expect(mockTeamAdminService.updateTeamAdmin).toHaveBeenCalledWith(
        adminId,
        mockTeamAdminDto,
      );
      expect(result).toEqual(updatedAdmin);
    });
    //8
    it('should throw NOT_FOUND when service throws NotFoundException', async () => {
      const notFound = new HttpException('Not found', HttpStatus.NOT_FOUND);
      mockTeamAdminService.updateTeamAdmin.mockRejectedValue(notFound);

      await expect(
        controller.updateTeamAdmin(adminId, mockTeamAdminDto),
      ).rejects.toThrow(HttpException);

      try {
        await controller.updateTeamAdmin(adminId, mockTeamAdminDto);
      } catch (e) {
        const err = e as any;
        expect(err.getStatus()).toBe(HttpStatus.NOT_FOUND);
      }
    });
    //9
    it('should throw INTERNAL_SERVER_ERROR for non-HttpException errors', async () => {
      const error = new Error('Database error');
      mockTeamAdminService.updateTeamAdmin.mockRejectedValue(error);

      await expect(
        controller.updateTeamAdmin(adminId, mockTeamAdminDto),
      ).rejects.toThrow(HttpException);

      try {
        await controller.updateTeamAdmin(adminId, mockTeamAdminDto);
      } catch (e) {
        const err = e as any;
        expect(err.getStatus()).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
        expect(err.message).toContain('Failed to update team admin');
      }
    });
  });

  describe('deleteTeamAdmin (Controller Method)', () => {
    const adminId = 'test-uuid-123';
    //10
    it('should delete team admin successfully', async () => {
      mockTeamAdminService.removeTeamAdmin.mockResolvedValue(undefined);

      const result = await controller.deleteTeamAdmin(adminId);

      expect(mockTeamAdminService.removeTeamAdmin).toHaveBeenCalledWith(adminId);
      expect(result).toEqual({
        message: `Team admin with ID ${adminId} successfully deleted`,
      });
    });
    //11
    it('should throw NOT_FOUND when service throws NotFoundException', async () => {
      const notFound = new HttpException('Not found', HttpStatus.NOT_FOUND);
      mockTeamAdminService.removeTeamAdmin.mockRejectedValue(notFound);

      await expect(controller.deleteTeamAdmin(adminId)).rejects.toThrow(
        HttpException,
      );

      try {
        await controller.deleteTeamAdmin(adminId);
      } catch (e) {
        const err = e as any;
        expect(err.getStatus()).toBe(HttpStatus.NOT_FOUND);
      }
    });
    //12
    it('should throw INTERNAL_SERVER_ERROR for non-HttpException errors', async () => {
      const error = new Error('Database error');
      mockTeamAdminService.removeTeamAdmin.mockRejectedValue(error);

      await expect(controller.deleteTeamAdmin(adminId)).rejects.toThrow(
        HttpException,
      );

      try {
        await controller.deleteTeamAdmin(adminId);
      } catch (e) {
        const err = e as any;
        expect(err.getStatus()).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
        expect(err.message).toContain('Failed to delete team admin');
      }
    });
  });
});
