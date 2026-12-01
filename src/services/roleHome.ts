import type { UserRole } from '../types';

export const homeByRole: Record<UserRole, string> = {
  member: '/member',
  coach: '/coach',
  admin: '/admin',
  owner: '/owner',
  gym_fo: '/gym-fo',
  clinic_fo: '/clinic-fo',
  badminton_fo: '/badminton-fo',
  store_fo: '/store-fo',
  cafe_fo: '/cafe',
  doctor: '/doctor',
};
