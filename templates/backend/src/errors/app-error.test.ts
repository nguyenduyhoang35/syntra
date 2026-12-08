import { describe, expect, it } from 'vitest';
import { AppError, isAppError } from './app-error.js';

describe('AppError', () => {
  it('should carry the status and code the error handler sends', () => {
    const error = new AppError('User not found', 404, 'USER_NOT_FOUND');

    expect(error.statusCode).toBe(404);
    expect(error.code).toBe('USER_NOT_FOUND');
    expect(error.isOperational).toBe(true);
  });

  it('should default to a 500 internal error', () => {
    expect(new AppError('boom')).toMatchObject({ statusCode: 500, code: 'INTERNAL_ERROR' });
  });

  it('should tell an AppError from any other error', () => {
    expect(isAppError(new AppError('known'))).toBe(true);
    expect(isAppError(new Error('unknown'))).toBe(false);
  });
});
