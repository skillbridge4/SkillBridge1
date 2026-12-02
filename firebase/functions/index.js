import { beforeUserCreated, beforeUserSignedIn } from 'firebase-functions/v2/identity';

const authenticatedClaims = { role: 'authenticated' };

export const attachSupabaseRoleOnCreate = beforeUserCreated(() => ({
  customClaims: authenticatedClaims
}));

export const attachSupabaseRoleOnSignIn = beforeUserSignedIn(() => ({
  customClaims: authenticatedClaims
}));
