import { useAuthStore } from '../src/stores/auth-store';

jest.mock('react-native-mmkv', () => ({
  MMKV: jest.fn().mockImplementation(() => ({
    getString: jest.fn(),
    set: jest.fn(),
    delete: jest.fn(),
  })),
}));

describe('useAuthStore', () => {
  const user = { id: 'user-1', email: 'ada@example.com', name: 'Ada' };

  it('should keep the token and user after sign-in', () => {
    useAuthStore.getState().setAuth('token-1', user);

    expect(useAuthStore.getState()).toMatchObject({ token: 'token-1', user });
  });

  it('should forget both on logout', () => {
    useAuthStore.getState().setAuth('token-1', user);
    useAuthStore.getState().logout();

    expect(useAuthStore.getState()).toMatchObject({ token: null, user: null });
  });
});
