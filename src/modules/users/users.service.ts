import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, UserRole } from './entities/user.entity';

/** Why a user may not sign in, or null if they can. Admin blocks can expire. */
export function accessDeniedReason(user: Pick<User, 'isActive' | 'isBlocked' | 'blockedUntil'>): string | null {
  if (user.isBlocked && (!user.blockedUntil || new Date(user.blockedUntil) > new Date())) {
    return 'This account has been blocked. Contact Orfaro support.';
  }
  if (!user.isActive) {
    return 'This account has been deactivated. Contact the store owner.';
  }
  return null;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    public readonly usersRepository: Repository<User>,
  ) {}

  async create(userData: Partial<User>): Promise<User> {
    const user = this.usersRepository.create(userData);
    return this.usersRepository.save(user);
  }

  async update(id: string, userData: Partial<User>): Promise<User | null> {
    await this.usersRepository.update(id, userData);
    return this.findById(id);
  }

  /** Case-insensitive, since emails were stored as typed before invitations lowercased them. */
  async findByEmail(email: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('LOWER(user.email) = LOWER(:email)', { email: email.trim() })
      .getOne();
  }

  async findById(id: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { id } });
  }

  async findAll(): Promise<User[]> {
    return this.usersRepository.find();
  }

  async findAllPaginated(
    page: number = 1,
    limit: number = 10,
    role?: UserRole,
    search?: string,
  ): Promise<{ data: User[]; total: number }> {
    const query = this.usersRepository.createQueryBuilder('user');

    if (role) {
      query.andWhere('user.role = :role', { role });
    }

    if (search) {
      query.andWhere(
        '(user.email ILIKE :search OR user.firstName ILIKE :search OR user.lastName ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    const [data, total] = await query
      .skip((page - 1) * limit)
      .take(limit)
      .orderBy('user.createdAt', 'DESC')
      .getManyAndCount();

    return { data, total };
  }

  async blockUser(
    id: string,
    isBlocked: boolean,
    reason?: string,
    until?: Date,
  ): Promise<User | null> {
    await this.usersRepository.update(id, {
      isBlocked,
      blockReason: reason,
      blockedUntil: until,
    });
    return this.findById(id);
  }
}
