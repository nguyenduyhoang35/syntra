import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';

describe('UsersService', () => {
  const user = { id: 'user-1', email: 'ada@example.com', name: 'Ada' };
  const repository = {
    findByEmail: jest.fn(),
    findById: jest.fn(),
    findAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  let service: UsersService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [UsersService, { provide: UsersRepository, useValue: repository }],
    }).compile();
    service = moduleRef.get(UsersService);
  });

  it('should refuse a second user with the same email', async () => {
    repository.findByEmail.mockResolvedValue(user);

    await expect(
      service.create({ email: user.email, password: 'secret-password', name: 'Ada' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('should create a user whose email is free', async () => {
    repository.findByEmail.mockResolvedValue(null);
    repository.create.mockResolvedValue(user);

    await expect(
      service.create({ email: user.email, password: 'secret-password', name: 'Ada' }),
    ).resolves.toEqual(user);
  });

  it('should report a missing user as not found, before updating it', async () => {
    repository.findById.mockResolvedValue(null);

    await expect(service.update('missing', { name: 'Grace' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(repository.update).not.toHaveBeenCalled();
  });
});
