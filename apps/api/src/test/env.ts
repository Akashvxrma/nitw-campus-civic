import { memoryBucket } from './r2';

// Test-only secrets and bindings. Never real values.
export const testSecrets = {
  GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com',
  JWT_SECRET: 'test-jwt-secret-that-is-at-least-32-chars',
  ESCROW_ENCRYPTION_KEY: btoa('0123456789abcdef0123456789abcdef'),
  TURNSTILE_SECRET_KEY: 'test-turnstile-secret',
  MEDIA_BUCKET: memoryBucket(),
};
