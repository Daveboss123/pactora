import { authRequest } from './api';

/**
 * Authentication calls go through the provider routes. Errors carry a provider
 * code; `friendlyAuthError` turns the ones a customer can act on into plain
 * language, and leaves everything else to the server's message.
 */
export const signIn = (email: string, password: string) =>
  authRequest('sign-in/email', { email, password });

/** Verification links return to sign-in with a short confirmation banner. */
export const VERIFIED_CALLBACK = '/sign-in?verified=true';

export const signUp = (input: { email: string; password: string; name: string }) =>
  authRequest('sign-up/email', { ...input, callbackURL: VERIFIED_CALLBACK });

export const signOut = () => authRequest('sign-out', {});

export const resendVerification = (email: string) =>
  authRequest('send-verification-email', { email, callbackURL: VERIFIED_CALLBACK });

export const requestPasswordReset = (email: string) =>
  authRequest('request-password-reset', { email, redirectTo: '/reset-password' });

export const resetPassword = (token: string, newPassword: string) =>
  authRequest('reset-password', { token, newPassword });

export const updateName = (name: string) => authRequest('update-user', { name });

const messages: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'That email and password do not match.',
  INVALID_CREDENTIALS: 'That email and password do not match.',
  EMAIL_NOT_VERIFIED: 'Verify your email address before signing in. You can request a new link below.',
  USER_ALREADY_EXISTS: 'An account already exists for this email. Sign in instead.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'An account already exists for this email. Sign in instead.',
  PASSWORD_TOO_SHORT: 'Use at least 12 characters for your password.',
  PASSWORD_TOO_LONG: 'Use 128 characters or fewer for your password.',
  INVALID_TOKEN: 'This link is no longer valid. Request a new one.',
  INVALID_EMAIL: 'Enter a valid email address.',
  TOO_MANY_REQUESTS: 'Too many attempts. Wait a minute and try again.'
};

export function friendlyAuthError(message: string | undefined, code?: string): string {
  if (code && messages[code]) return messages[code];
  if (message && !/^[A-Z0-9_]+$/.test(message)) return message;
  return 'That did not work. Check your details and try again.';
}
