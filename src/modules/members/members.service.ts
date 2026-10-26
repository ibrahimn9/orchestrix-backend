import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { createHash, randomBytes } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { User, UserRole } from '../users/entities/user.entity';
import { Store } from '../stores/entities/store.entity';
import { StoreInvitation } from './entities/store-invitation.entity';
import { AcceptInvitationDto, InviteMemberDto, UpdateMemberDto } from './dto/create-member.dto';
import { MailService } from '../mail/mail.service';
import { AuthService } from '../auth/auth.service';
import { invitationEmail, InviteLanguage } from './invitation-email';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const fullName = (u?: Pick<User, 'firstName' | 'lastName'> | null) =>
  [u?.firstName, u?.lastName].filter(Boolean).join(' ').trim();

/**
 * Staff management, Shopify-style: the owner invites people by email, they
 * set their own name and password from the invite link and join one store as
 * operators. Owners can deactivate (blocks sign-in at once) or remove staff.
 */
@Injectable()
export class MembersService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(Store)
    private storesRepository: Repository<Store>,
    @InjectRepository(StoreInvitation)
    private invitationsRepository: Repository<StoreInvitation>,
    private dataSource: DataSource,
    private mailService: MailService,
    private authService: AuthService,
    private config: ConfigService,
  ) {}

  async findAll(user: User, storeId: string) {
    const store = await this.ownedStore(user, storeId);
    const [members, invitations] = await Promise.all([
      this.usersRepository.find({
        where: { assignedStore: { id: storeId }, role: UserRole.OPERATOR },
        order: { createdAt: 'ASC' },
      }),
      this.invitationsRepository.find({
        where: { storeId },
        relations: ['invitedBy'],
        order: { createdAt: 'DESC' },
      }),
    ]);

    return {
      owner: {
        id: store.owner.id,
        email: store.owner.email,
        firstName: store.owner.firstName,
        lastName: store.owner.lastName,
        lastLoginAt: store.owner.lastLoginAt,
      },
      members: members.map((m) => this.presentMember(m)),
      invitations: invitations.map((i) => this.presentInvitation(i)),
      emailEnabled: this.mailService.enabled,
    };
  }

  async invite(user: User, dto: InviteMemberDto) {
    const store = await this.ownedStore(user, dto.storeId);
    await this.assertCanJoin(dto.email, store);

    const token = randomBytes(32).toString('base64url');
    const existing = await this.invitationsRepository.findOne({
      where: { storeId: store.id, email: dto.email },
    });
    const invitation = this.invitationsRepository.merge(existing ?? this.invitationsRepository.create(), {
      email: dto.email,
      firstName: dto.firstName || existing?.firstName || null,
      lastName: dto.lastName || existing?.lastName || null,
      storeId: store.id,
      invitedBy: user,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + INVITE_TTL_MS),
    });
    const saved = await this.invitationsRepository.save(invitation);
    return this.deliver(saved, store, user, token, dto.language);
  }

  /** New token and expiry: the old link stops working. */
  async resend(user: User, id: string, language?: InviteLanguage) {
    const invitation = await this.invitationsRepository.findOne({ where: { id } });
    if (!invitation) throw new NotFoundException('Invitation not found');
    const store = await this.ownedStore(user, invitation.storeId);

    const token = randomBytes(32).toString('base64url');
    invitation.tokenHash = hashToken(token);
    invitation.expiresAt = new Date(Date.now() + INVITE_TTL_MS);
    invitation.invitedBy = user;
    const saved = await this.invitationsRepository.save(invitation);
    return this.deliver(saved, store, user, token, language);
  }

  async revoke(user: User, id: string) {
    const invitation = await this.invitationsRepository.findOne({ where: { id } });
    if (!invitation) throw new NotFoundException('Invitation not found');
    await this.ownedStore(user, invitation.storeId);
    await this.invitationsRepository.delete(invitation.id);
    return { id };
  }

  async update(user: User, id: string, dto: UpdateMemberDto) {
    const member = await this.ownedMember(user, id);
    member.isActive = dto.isActive;
    return this.presentMember(await this.usersRepository.save(member));
  }

  async remove(user: User, id: string) {
    const member = await this.ownedMember(user, id);
    await this.usersRepository.delete(member.id);
    return { id };
  }

  /** Public: what the invite page shows before the person sets a password. */
  async findInvitation(token: string) {
    const invitation = await this.invitationByToken(token);
    return {
      email: invitation.email,
      firstName: invitation.firstName,
      lastName: invitation.lastName,
      storeName: invitation.store.name,
      invitedBy: fullName(invitation.invitedBy) || null,
    };
  }

  /** Public: creates the operator account and signs them in. */
  async accept(token: string, dto: AcceptInvitationDto) {
    const invitation = await this.invitationByToken(token);
    await this.assertCanJoin(invitation.email, invitation.store);

    const user = await this.dataSource.transaction(async (manager) => {
      // A former operator whose store was deleted keeps their row; reuse it
      const existing = await manager
        .createQueryBuilder(User, 'user')
        .where('LOWER(user.email) = :email', { email: invitation.email })
        .getOne();
      const account = manager.merge(User, existing ?? manager.create(User), {
        email: existing?.email ?? invitation.email,
        firstName: dto.firstName,
        lastName: dto.lastName,
        password: await bcrypt.hash(dto.password, 10),
        role: UserRole.OPERATOR,
        isActive: true,
        assignedStore: { id: invitation.storeId } as Store,
      });
      const saved = await manager.save(User, account);
      await manager.delete(StoreInvitation, invitation.id);
      return saved;
    });

    return this.authService.createSession(user);
  }

  private async deliver(invitation: StoreInvitation, store: Store, inviter: User, token: string, language?: InviteLanguage) {
    const frontendUrl = (this.config.get<string>('FRONTEND_URL') || 'http://localhost:5174').replace(/\/$/, '');
    const inviteUrl = `${frontendUrl}/invite/${token}${language ? `?lang=${language}` : ''}`;
    const email = invitationEmail({
      storeName: store.name,
      inviterName: fullName(inviter) || inviter.email,
      inviteUrl,
      language,
    });
    const emailSent = await this.mailService.send({ to: invitation.email, ...email });
    return { invitation: this.presentInvitation(invitation), inviteUrl, emailSent };
  }

  /**
   * One account = one store (operators have a single assignedStore), so an
   * email already used by an owner or another store's staff can't be invited.
   */
  private async assertCanJoin(email: string, store: Store) {
    const existing = await this.usersRepository
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.assignedStore', 'assignedStore')
      .where('LOWER(user.email) = :email', { email: email.toLowerCase() })
      .getOne();
    if (!existing) return;
    if (existing.id === store.owner?.id) {
      throw new ConflictException('You are the owner of this store.');
    }
    if (existing.role === UserRole.OPERATOR && existing.assignedStore?.id === store.id) {
      throw new ConflictException('This person is already a member of this store.');
    }
    if (existing.role === UserRole.OPERATOR && !existing.assignedStore) return;
    throw new ConflictException(
      'This email already has an Orfaro account (store owner or staff of another store). Use a different email.',
    );
  }

  private async invitationByToken(token: string) {
    const invitation = await this.invitationsRepository.findOne({
      where: { tokenHash: hashToken(token) },
      relations: ['store', 'store.owner', 'invitedBy'],
    });
    if (!invitation) {
      throw new NotFoundException('This invitation link is not valid. It may have been revoked or already used.');
    }
    if (invitation.expiresAt < new Date()) {
      throw new GoneException('This invitation has expired. Ask the store owner to send a new one.');
    }
    return invitation;
  }

  private async ownedStore(user: User, storeId: string) {
    const store = await this.storesRepository.findOne({ where: { id: storeId }, relations: ['owner'] });
    if (!store) throw new NotFoundException('Store not found');
    if (store.owner?.id !== user.id && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only the store owner can manage members');
    }
    return store;
  }

  private async ownedMember(user: User, id: string) {
    const member = await this.usersRepository.findOne({
      where: { id, role: UserRole.OPERATOR },
      relations: ['assignedStore', 'assignedStore.owner'],
    });
    if (!member || !member.assignedStore) throw new NotFoundException('Member not found');
    if (member.assignedStore.owner?.id !== user.id && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only the store owner can manage members');
    }
    return member;
  }

  private presentMember(member: User) {
    return {
      id: member.id,
      email: member.email,
      firstName: member.firstName,
      lastName: member.lastName,
      isActive: member.isActive,
      lastLoginAt: member.lastLoginAt,
      createdAt: member.createdAt,
    };
  }

  private presentInvitation(invitation: StoreInvitation) {
    return {
      id: invitation.id,
      email: invitation.email,
      firstName: invitation.firstName,
      lastName: invitation.lastName,
      expiresAt: invitation.expiresAt,
      expired: invitation.expiresAt < new Date(),
      invitedBy: fullName(invitation.invitedBy) || null,
      createdAt: invitation.createdAt,
    };
  }
}
