import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from 'src/prisma.service';
import { ApplicationsService } from './applications.service';

describe('ApplicationsService', () => {
  let service: ApplicationsService;
  let prismaService: {
    $transaction: jest.Mock;
    applications: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    users: {
      findMany: jest.Mock;
    };
    userApplications: {
      deleteMany: jest.Mock;
      createMany: jest.Mock;
      findMany: jest.Mock;
    };
  };

  beforeEach(async () => {
    prismaService = {
      $transaction: jest.fn((callback) => callback(prismaService)),
      applications: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      users: {
        findMany: jest.fn(),
      },
      userApplications: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
        findMany: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ApplicationsService,
        {
          provide: PrismaService,
          useValue: prismaService,
        },
      ],
    }).compile();

    service = module.get<ApplicationsService>(ApplicationsService);
  });

  it('gets applications ordered for display', async () => {
    const applications = [{ id: 1, key: 'hrm', name: 'HRM' }];
    prismaService.applications.findMany.mockResolvedValue(applications);

    await expect(service.findAll()).resolves.toBe(applications);
    expect(prismaService.applications.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ default_order: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      }),
    );
  });

  it('creates an application with normalized input', async () => {
    const application = { id: 1, key: 'hrm', name: 'HRM' };
    prismaService.applications.findUnique.mockResolvedValue(null);
    prismaService.applications.create.mockResolvedValue(application);

    await expect(
      service.create({
        key: ' hrm ',
        name: ' HRM ',
        description: ' ',
        default_order: 1,
      }),
    ).resolves.toBe(application);
    expect(prismaService.applications.create).toHaveBeenCalledWith({
      data: {
        key: 'hrm',
        name: 'HRM',
        description: null,
        default_order: 1,
        is_active: true,
        requires_access: true,
      },
    });
  });

  it('creates an application with launcher display fields', async () => {
    prismaService.applications.findUnique.mockResolvedValue(null);
    prismaService.applications.create.mockResolvedValue({ id: 2 });

    await service.create({
      key: 'crm',
      name: 'CRM',
      url: ' https://crm.example.com ',
      icon: 'Users',
      color: 'teal',
      requires_access: false,
    });

    expect(prismaService.applications.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        url: 'https://crm.example.com',
        icon: 'Users',
        color: 'teal',
        requires_access: false,
      }),
    });
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', '//evil.com', 'ftp://x'])(
    'rejects unsafe url %s',
    async (url) => {
      prismaService.applications.findUnique.mockResolvedValue(null);

      await expect(
        service.create({ key: 'crm', name: 'CRM', url }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaService.applications.create).not.toHaveBeenCalled();
    },
  );

  it('accepts internal path url', async () => {
    prismaService.applications.findUnique.mockResolvedValue(null);
    prismaService.applications.create.mockResolvedValue({ id: 3 });

    await service.create({ key: 'hrm', name: 'HRM', url: '/home' });

    expect(prismaService.applications.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ url: '/home' }),
    });
  });

  it('rejects icon and color outside the preset lists', async () => {
    prismaService.applications.findUnique.mockResolvedValue(null);

    await expect(
      service.create({ key: 'a', name: 'A', icon: 'NotAnIcon' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create({ key: 'a', name: 'A', color: '#ff0000' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('builds launcher list with has_access per user', async () => {
    const base = {
      description: null,
      url: '/x',
      icon: null,
      color: null,
      default_order: 0,
    };
    prismaService.applications.findMany.mockResolvedValue([
      { ...base, id: 1, key: 'open', name: 'Open', requires_access: false },
      {
        ...base,
        id: 2,
        key: 'granted',
        name: 'Granted',
        requires_access: true,
      },
      { ...base, id: 3, key: 'denied', name: 'Denied', requires_access: true },
    ]);
    prismaService.userApplications.findMany.mockResolvedValue([
      { application_id: 2 },
    ]);

    const result = await service.findLauncher(7);

    expect(prismaService.applications.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { is_active: true } }),
    );
    expect(prismaService.userApplications.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { user_id: 7 } }),
    );
    expect(result.map((item) => [item.key, item.has_access])).toEqual([
      ['open', true],
      ['granted', true],
      ['denied', false],
    ]);
  });

  it('throws ConflictException when key already exists', async () => {
    prismaService.applications.findUnique.mockResolvedValue({
      id: 1,
      key: 'hrm',
    });

    await expect(
      service.create({
        key: 'hrm',
        name: 'HRM',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('updates an application', async () => {
    const application = { id: 1, key: 'production', name: 'Production' };
    prismaService.applications.findUnique
      .mockResolvedValueOnce({ id: 1, key: 'hrm' })
      .mockResolvedValueOnce(null);
    prismaService.applications.update.mockResolvedValue(application);

    await expect(
      service.update(1, {
        key: 'production',
        name: 'Production',
        is_active: false,
      }),
    ).resolves.toBe(application);
    expect(prismaService.applications.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: {
        key: 'production',
        name: 'Production',
        is_active: false,
      },
    });
  });

  it('throws BadRequestException when update has no fields', async () => {
    prismaService.applications.findUnique.mockResolvedValue({ id: 1 });

    await expect(service.update(1, {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('deletes an application', async () => {
    const application = { id: 1, key: 'hrm' };
    prismaService.applications.findUnique.mockResolvedValue(application);
    prismaService.applications.delete.mockResolvedValue(application);

    await expect(service.delete(1)).resolves.toBe(application);
    expect(prismaService.applications.delete).toHaveBeenCalledWith({
      where: { id: 1 },
    });
  });

  it('throws NotFoundException when application does not exist', async () => {
    prismaService.applications.findUnique.mockResolvedValue(null);

    await expect(service.findById(1)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('gets users assigned to an application', async () => {
    const users = [{ id: 2, username: '002', name: 'Nguyen Van A' }];
    prismaService.applications.findUnique.mockResolvedValue({ id: 1 });
    prismaService.users.findMany.mockResolvedValue(users);

    await expect(service.findUsers(1)).resolves.toBe(users);
    expect(prismaService.users.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userApplications: { some: { application_id: 1 } },
        },
      }),
    );
  });

  it('replaces the users assigned to an application', async () => {
    const users = [{ id: 2 }, { id: 3 }];
    prismaService.applications.findUnique.mockResolvedValue({ id: 1 });
    prismaService.users.findMany
      .mockResolvedValueOnce(users)
      .mockResolvedValueOnce(users);
    prismaService.userApplications.deleteMany.mockResolvedValue({ count: 1 });
    prismaService.userApplications.createMany.mockResolvedValue({ count: 2 });

    await expect(service.syncUsers(1, [2, 3, 3])).resolves.toBe(users);
    expect(prismaService.userApplications.deleteMany).toHaveBeenCalledWith({
      where: { application_id: 1 },
    });
    expect(prismaService.userApplications.createMany).toHaveBeenCalledWith({
      data: [
        { application_id: 1, user_id: 2 },
        { application_id: 1, user_id: 3 },
      ],
    });
  });
});
