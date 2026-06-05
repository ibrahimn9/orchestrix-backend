import { Injectable, NotFoundException, ForbiddenException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { User, UserRole } from '../users/entities/user.entity';
import { Store } from '../stores/entities/store.entity';
import { CreateMemberDto } from './dto/create-member.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import * as bcrypt from 'bcryptjs';

@Injectable()
export class MembersService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(Store)
    private storesRepository: Repository<Store>,
  ) {}

  async findAll(owner: User) {
    // Find all stores owned by this user
    const ownedStores = await this.storesRepository.find({
      where: { owner: { id: owner.id } },
      select: ['id']
    });

    if (ownedStores.length === 0) return [];

    const storeIds = ownedStores.map(s => s.id);

    // Find all users assigned to these stores
    const operators = await this.usersRepository.find({
      where: { 
        assignedStore: { id: In(storeIds) },
        role: UserRole.OPERATOR
      },
      relations: ['assignedStore']
    });

    return operators.map(op => {
      const { password, assignedStore, ownedStores, ...result } = op;
      return {
        ...result,
        assignedStore: assignedStore ? {
          id: assignedStore.id,
          name: assignedStore.name
        } : null
      };
    });
  }

  async create(createMemberDto: CreateMemberDto, owner: User) {
    // 1. Verify store ownership
    const store = await this.storesRepository.findOne({
      where: { id: createMemberDto.storeId, owner: { id: owner.id } }
    });

    if (!store) {
      throw new ForbiddenException('You do not own this store or it does not exist');
    }

    // 2. Check if email already exists
    const existingUser = await this.usersRepository.findOne({ where: { email: createMemberDto.email } });
    if (existingUser) {
      throw new ConflictException('Email already in use');
    }

    // 3. Hash password
    const hashedPassword = await bcrypt.hash(createMemberDto.password, 10);

    // 4. Create operator
    const operator = this.usersRepository.create({
      ...createMemberDto,
      password: hashedPassword,
      role: UserRole.OPERATOR,
      assignedStore: store,
    });

    const saved = await this.usersRepository.save(operator);
    const { password: _, assignedStore: savedStore, ownedStores: __, ...result } = saved;
    return {
      ...result,
      assignedStore: savedStore ? { id: savedStore.id, name: savedStore.name } : null
    };
  }

  async update(id: string, updateMemberDto: UpdateMemberDto, owner: User) {
    const operator = await this.usersRepository.findOne({
      where: { id, role: UserRole.OPERATOR },
      relations: ['assignedStore', 'assignedStore.owner']
    });

    if (!operator) {
      throw new NotFoundException('Operator not found');
    }

    // Verify ownership of the current store
    if (operator.assignedStore.owner.id !== owner.id) {
      throw new ForbiddenException('You do not have permission to manage this operator');
    }

    // If changing store, verify ownership of the new store
    if (updateMemberDto.storeId) {
      const newStore = await this.storesRepository.findOne({
        where: { id: updateMemberDto.storeId, owner: { id: owner.id } }
      });
      if (!newStore) {
        throw new ForbiddenException('You do not own the target store');
      }
      operator.assignedStore = newStore;
    }

    if (updateMemberDto.password) {
      operator.password = await bcrypt.hash(updateMemberDto.password, 10);
    }

    if (updateMemberDto.email) operator.email = updateMemberDto.email;
    if (updateMemberDto.firstName) operator.firstName = updateMemberDto.firstName;
    if (updateMemberDto.lastName) operator.lastName = updateMemberDto.lastName;

    const saved = await this.usersRepository.save(operator);
    const { password: _, assignedStore: savedStore, ownedStores: __, ...result } = saved;
    return {
      ...result,
      assignedStore: savedStore ? { id: savedStore.id, name: savedStore.name } : null
    };
  }

  async remove(id: string, owner: User) {
    const operator = await this.usersRepository.findOne({
      where: { id, role: UserRole.OPERATOR },
      relations: ['assignedStore', 'assignedStore.owner']
    });

    if (!operator) {
      throw new NotFoundException('Operator not found');
    }

    if (operator.assignedStore.owner.id !== owner.id) {
      throw new ForbiddenException('You do not have permission to delete this operator');
    }

    return await this.usersRepository.remove(operator);
  }
}
