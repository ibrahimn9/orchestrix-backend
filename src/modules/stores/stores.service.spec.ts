import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { StoresService } from './stores.service';
import { Store } from './entities/store.entity';
import { Category } from './entities/category.entity';
import { OrderStatusConfig } from './entities/order-status-config.entity';
import { User, UserRole } from '../users/entities/user.entity';

const owner = { id: 'owner-1', role: UserRole.STORE_OWNER } as User;
const otherOwner = { id: 'owner-2', role: UserRole.STORE_OWNER } as User;
const operator = { id: 'op-1', role: UserRole.OPERATOR } as User;
const otherOperator = { id: 'op-2', role: UserRole.OPERATOR } as User;

const makeStore = (): Store =>
  ({
    id: 'store-1',
    owner,
    operators: [operator],
    image: null,
  }) as unknown as Store;

describe('StoresService', () => {
  let service: StoresService;
  const storesRepo = {
    findOne: jest.fn(),
    create: jest.fn((data) => data),
    save: jest.fn((data) => Promise.resolve(data)),
  };
  const statusRepo = {
    count: jest.fn(),
    create: jest.fn((data) => data),
    save: jest.fn((data) => Promise.resolve(data)),
    manager: { transaction: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    storesRepo.findOne.mockResolvedValue(makeStore());

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StoresService,
        { provide: getRepositoryToken(Store), useValue: storesRepo },
        { provide: getRepositoryToken(Category), useValue: {} },
        {
          provide: getRepositoryToken(OrderStatusConfig),
          useValue: statusRepo,
        },
      ],
    }).compile();

    service = module.get<StoresService>(StoresService);
  });

  describe('findOneForUser', () => {
    it('allows the owner and the assigned operator', async () => {
      await expect(
        service.findOneForUser('store-1', owner),
      ).resolves.toBeDefined();
      await expect(
        service.findOneForUser('store-1', operator),
      ).resolves.toBeDefined();
    });

    it('rejects other sellers and unassigned operators', async () => {
      await expect(
        service.findOneForUser('store-1', otherOwner),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.findOneForUser('store-1', otherOperator),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('create', () => {
    beforeEach(() => {
      jest.spyOn(service as any, 'seedStatusConfigs').mockResolvedValue([]);
    });

    it('rejects negative delivery prices', async () => {
      await expect(
        service.create(
          {
            name: 'S',
            supportedWilayas: [
              {
                wilayaId: 16,
                wilayaName: 'Alger',
                homePriceDA: -1,
                officePriceDA: 0,
              },
            ],
          },
          owner,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('accepts well-formed delivery zones', async () => {
      const zones = [
        {
          wilayaId: 16,
          wilayaName: 'Alger',
          homePriceDA: 400,
          officePriceDA: 250,
        },
      ];
      const store = await service.create(
        { name: 'S', supportedWilayas: zones },
        owner,
      );
      expect(store.supportedWilayas).toEqual(zones);
    });

    it('only lets store owners create stores', async () => {
      await expect(service.create({ name: 'S' }, operator)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('updateStatusConfigs', () => {
    const config = { key: 'pending', labelEn: 'P', labelFr: 'P', labelAr: 'P' };

    it('rejects an empty list and duplicate keys', async () => {
      await expect(
        service.updateStatusConfigs('store-1', [], owner),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.updateStatusConfigs('store-1', [config, config], owner),
      ).rejects.toThrow(BadRequestException);
      expect(statusRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it('rejects other sellers', async () => {
      await expect(
        service.updateStatusConfigs('store-1', [config], otherOwner),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('updateCancellationBoundary', () => {
    it('rejects a position past the last status', async () => {
      statusRepo.count.mockResolvedValue(9);
      await expect(
        service.updateCancellationBoundary('store-1', 10, owner),
      ).rejects.toThrow(BadRequestException);
    });

    it('accepts null and in-range positions', async () => {
      statusRepo.count.mockResolvedValue(9);
      await expect(
        service.updateCancellationBoundary('store-1', 9, owner),
      ).resolves.toMatchObject({ cancellationBoundaryPosition: 9 });
      await expect(
        service.updateCancellationBoundary('store-1', null, owner),
      ).resolves.toMatchObject({ cancellationBoundaryPosition: null });
    });
  });
});
