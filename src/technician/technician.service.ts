/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
import {
  Injectable,
  NotFoundException,
  ConflictException,
  InternalServerErrorException,
  HttpException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Technician } from './entities/technician.entity';
import { CreateTechnicianDto } from './dto/create-technician.dto';
import { notifyInactiveByAdmin, emitTechnicianStatusChange } from '../main';
import { Session } from '../sessions/entities/session.entity';
import { UserRoleService } from '../user-role/user-role.service';
import { UserRoleEnum } from '../user-role/entities/user-role.entity';

@Injectable()
export class TechnicianService {
  constructor(
    @InjectRepository(Technician)
    private readonly technicianRepo: Repository<Technician>,
    private readonly userRoleService: UserRoleService,
  ) { }

  // Create a technician
  async createTechnician(dto: CreateTechnicianDto): Promise<Technician> {
    try {
      const normalizedServiceNum = dto.serviceNum.trim();
      await this.userRoleService.ensureCanAssignRole(
        normalizedServiceNum,
        UserRoleEnum.TECHNICIAN,
      );

      const technician = this.technicianRepo.create({
        ...dto,
        serviceNum: normalizedServiceNum,
      });
      const savedTech = await this.technicianRepo.save(technician);
      await this.userRoleService.assignRole(
        savedTech.serviceNum,
        UserRoleEnum.TECHNICIAN,
      );
      return savedTech;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      if (error.code === '23505') {
        throw new ConflictException(
          'Technician with the same Service Number or Email already exists.',
        );
      }
      throw new InternalServerErrorException('Failed to create technician.');
    }
  }

  // Get all technicians
  async findAllTechncians(): Promise<Technician[]> {
    try {
      return await this.technicianRepo.find();
    } catch (error) {
      throw new InternalServerErrorException('Failed to fetch technicians.');
    }
  }

  // Find technician by service number
  async findOneTechnician(serviceNum: string): Promise<Technician> {
    try {
      const technician = await this.technicianRepo.findOne({
        where: { serviceNum },
      });
      if (!technician) {
        throw new NotFoundException(
          `Technician with Service Number "${serviceNum}" not found.`,
        );
      }
      return technician;
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException('Error fetching technician.');
    }
  }

  // Update technician

  async updateTechnician(
    serviceNum: string,
    dto: CreateTechnicianDto,
  ): Promise<Technician> {
    try {
      const technician = await this.findOneTechnician(serviceNum);

      const previousServiceNum = technician.serviceNum;
      const targetServiceNum = dto.serviceNum?.trim() || previousServiceNum;
      const wasActive = technician.active;
      const willBeActive = dto.active;

      if (targetServiceNum !== previousServiceNum || willBeActive) {
        await this.userRoleService.ensureCanAssignRole(
          targetServiceNum,
          UserRoleEnum.TECHNICIAN,
        );
      }

      Object.assign(technician, {
        ...dto,
        serviceNum: targetServiceNum,
      });
      const savedTech = await this.technicianRepo.save(technician);

      // WebSocket notifications
      emitTechnicianStatusChange(savedTech.serviceNum, willBeActive);

      // If changing from active → inactive
      if (wasActive && willBeActive === false) {
        notifyInactiveByAdmin(savedTech.serviceNum);
      }

      if (targetServiceNum !== previousServiceNum) {
        await this.userRoleService.syncRoleAfterProfileRemoval(
          previousServiceNum,
          UserRoleEnum.TECHNICIAN,
        );
      }

      // Automatically force sync the role in case it is a legacy/unsynced technician
      if (willBeActive) {
        await this.userRoleService.assignRole(
          savedTech.serviceNum,
          UserRoleEnum.TECHNICIAN,
        );
      }

      return savedTech;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new InternalServerErrorException('Failed to update technician.');
    }
  }

  // Delete technician by service number
  async deleteTechnician(serviceNum: string): Promise<void> {
    try {
      // First, verify the technician exists
      const technician = await this.technicianRepo.findOne({ where: { serviceNum } });
      if (!technician) {
        throw new NotFoundException(
          `Technician with Service Number "${serviceNum}" not found.`,
        );
      }

      // Delete associated sessions first (cascade delete)
      // Sessions reference technicians, so we need to remove them first
      await this.technicianRepo.query(
        'DELETE FROM sessions WHERE technician_service_number = $1',
        [serviceNum],
      );

      // Now delete the technician and sync user_roles
      await this.technicianRepo.delete({ serviceNum });
      await this.userRoleService.syncRoleAfterProfileRemoval(
        serviceNum,
        UserRoleEnum.TECHNICIAN,
      );
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new InternalServerErrorException('Failed to delete technician.');
    }
  }

  async updateTechnicianActive(
    serviceNum: string,
    active: boolean,
  ): Promise<void> {
    const result = await this.technicianRepo.update({ serviceNum }, { active });

    if (result.affected === 0) {
      throw new NotFoundException(
        `Technician with Service Number "${serviceNum}" not found.`,
      );
    }
  }

  async findActiveTechnicians(): Promise<Technician[]> {
    return this.technicianRepo.find({ where: { active: true } });
  }

  async checkTechnicianStatus(): Promise<
    { serviceNum: string; active: string }[]
  > {
    try {
      const all = await this.technicianRepo.find();
      return all.map((t) => ({ serviceNum: t.serviceNum, active: 'true' })); // simplified logic
    } catch (error) {
      throw new Error('Failed to retrieve technician status');
    }
  }

  //get technician including sessions
  async getTechnicianWithSessions(serviceNum: string): Promise<Technician> {
    try {
      const technician = await this.technicianRepo.findOne({
        where: { serviceNum },
        relations: ['sessions'],
      });
      if (!technician) {
        throw new NotFoundException(
          `Technician with Service Number "${serviceNum}" not found.`,
        );
      }
      return technician;
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException(
        'Error fetching technician with sessions.',
      );
    }
  }

  //getAllTechnicianNameWithSessions By Main category
  async getAllTechnicianNameWithSessionsByMainCategory(
    teamId: string,
  ): Promise<{ serviceNum: string; name: string; sessions: Session[] }[]> {
    try {
      const technicians = await this.technicianRepo
        .createQueryBuilder('technician')
        .leftJoinAndSelect('technician.sessions', 'session')
        .where('technician.teamId = :teamId', { teamId })
        .select(['technician.serviceNum', 'technician.name', 'session'])
        .getMany();
      return technicians.map((tech) => ({
        serviceNum: tech.serviceNum,
        name: tech.name,
        sessions: tech.sessions,
      }));
    } catch (error) {
      throw new InternalServerErrorException(
        'Failed to fetch technicians with sessions by main category.',
      );
    }
  }
}