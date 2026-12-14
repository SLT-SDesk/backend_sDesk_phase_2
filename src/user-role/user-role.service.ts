import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserRole, UserRoleEnum } from './entities/user-role.entity';
import { TeamAdmin } from '../teamadmin/entities/teamadmin.entity';
import { Technician } from '../technician/entities/technician.entity';

@Injectable()
export class UserRoleService {
  constructor(
    @InjectRepository(UserRole)
    private readonly repo: Repository<UserRole>,
    @InjectRepository(TeamAdmin)
    private readonly teamAdminRepo: Repository<TeamAdmin>,
    @InjectRepository(Technician)
    private readonly technicianRepo: Repository<Technician>,
  ) {}

  async getRoleByServiceNum(serviceNum: string): Promise<UserRoleEnum> {
    const record = await this.repo.findOne({ where: { serviceNum } });

    console.log('ROLE CHECK:', serviceNum, record?.role ?? UserRoleEnum.USER);

    return record?.role ?? UserRoleEnum.USER;
  }

  /**
   * Ensures a single user cannot hold conflicting roles across user_roles,
   * technicians, and team_admins.
   */
  async ensureCanAssignRole(
    serviceNum: string,
    targetRole: UserRoleEnum,
  ): Promise<void> {
    const normalizedServiceNum = serviceNum?.trim();
    if (!normalizedServiceNum) {
      throw new BadRequestException('Service number is required');
    }

    if (targetRole !== UserRoleEnum.TECHNICIAN) {
      const existingTech = await this.technicianRepo.findOne({
        where: { serviceNum: normalizedServiceNum },
      });
      if (existingTech) {
        throw new ConflictException(
          `User "${normalizedServiceNum}" is already registered as a Technician and cannot be assigned role "${targetRole}".`,
        );
      }
    }

    if (targetRole !== UserRoleEnum.ADMIN) {
      const existingAdmin = await this.teamAdminRepo.findOne({
        where: { serviceNumber: normalizedServiceNum },
      });
      if (existingAdmin) {
        throw new ConflictException(
          `User "${normalizedServiceNum}" is already registered as a Team Admin and cannot be assigned role "${targetRole}".`,
        );
      }
    }

    const existingRole = await this.repo.findOne({
      where: { serviceNum: normalizedServiceNum },
    });
    if (
      existingRole &&
      existingRole.role !== UserRoleEnum.USER &&
      existingRole.role !== targetRole &&
      targetRole !== UserRoleEnum.USER
    ) {
      throw new ConflictException(
        `User "${normalizedServiceNum}" already has role "${existingRole.role}" and cannot be assigned role "${targetRole}".`,
      );
    }
  }

  private async upsertRole(
    serviceNum: string,
    role: UserRoleEnum,
  ): Promise<UserRole> {
    let record = await this.repo.findOne({ where: { serviceNum } });

    if (!record) {
      record = this.repo.create({
        serviceNum,
        role,
      });
    } else {
      record.role = role;
    }

    return this.repo.save(record);
  }

  async assignRole(serviceNum: string, role: UserRoleEnum): Promise<UserRole> {
    const normalizedServiceNum = serviceNum?.trim();
    if (!normalizedServiceNum) {
      throw new BadRequestException('Service number is required');
    }
    await this.ensureCanAssignRole(normalizedServiceNum, role);
    return this.upsertRole(normalizedServiceNum, role);
  }

  /**
   * Updates or clears user_roles after removing a Technician or TeamAdmin profile.
   * Preserves the remaining role if a legacy record still exists in the other table.
   */
  async syncRoleAfterProfileRemoval(
    serviceNum: string,
    removedRole: UserRoleEnum,
  ): Promise<void> {
    const normalizedServiceNum = serviceNum?.trim();
    if (!normalizedServiceNum) {
      return;
    }

    if (removedRole === UserRoleEnum.TECHNICIAN) {
      const existingAdmin = await this.teamAdminRepo.findOne({
        where: { serviceNumber: normalizedServiceNum },
      });
      if (existingAdmin) {
        await this.upsertRole(normalizedServiceNum, UserRoleEnum.ADMIN);
        return;
      }
    } else if (removedRole === UserRoleEnum.ADMIN) {
      const existingTech = await this.technicianRepo.findOne({
        where: { serviceNum: normalizedServiceNum },
      });
      if (existingTech) {
        await this.upsertRole(normalizedServiceNum, UserRoleEnum.TECHNICIAN);
        return;
      }
    }

    const existingRole = await this.repo.findOne({
      where: { serviceNum: normalizedServiceNum },
    });
    if (existingRole && existingRole.role === removedRole) {
      await this.repo.delete({ serviceNum: normalizedServiceNum });
    }
  }

  async removeRole(serviceNum: string): Promise<void> {
    await this.repo.delete({ serviceNum });
  }
}
