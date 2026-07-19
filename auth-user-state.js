function getProviderIds(user) {
  return new Set(user?.providerData?.map((provider) => provider.providerId) || []);
}

export function isGoogleAuthUser(user) {
  return getProviderIds(user).has("google.com");
}

export function requiresEmailVerification(user) {
  if (!user || isGoogleAuthUser(user)) {
    return false;
  }

  return Boolean(user.email) && user.emailVerified !== true;
}

export function getAppUser(user) {
  return user && !requiresEmailVerification(user) ? user : null;
}
