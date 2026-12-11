/** Safe authentication responses. Provider/Prisma detail stays in diagnostics. */
export function authFailure(error: unknown) {
  const value = error as { code?: string; errorCode?: string; name?: string; statusCode?: number };
  const code = value?.code || value?.errorCode || '';
  if (/^P\d{4}$/.test(code) || value?.name?.startsWith('PrismaClient')) {
    const unavailable = ['P1000', 'P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2037'].includes(code);
    // Preserve existing conflict/not-found semantics for expected database outcomes.
    if (['P2002', 'P2003', 'P2025', 'P2034'].includes(code)) return null;
    return { status: unavailable ? 503 : 500, code: unavailable ? 'AUTH_DATABASE_UNAVAILABLE' : 'AUTH_DATABASE_ERROR',
      message: unavailable ? 'Sign-in could not reach your account. Please try again shortly.' : 'Sign-in could not load your account. Please contact Zawana support with the reference below.', retryable: unavailable && code !== 'P1000' };
  }
  if (!value?.statusCode || value.statusCode >= 500) {
    if (['AUTH_UNAVAILABLE', 'AUTH_CONFIGURATION', 'AUTH_VERIFICATION_FAILED'].includes(value?.code || ''))
      return { status: 503, code: value.code!, message: 'Sign-in is temporarily unavailable. Please try again shortly.', retryable: value.code === 'AUTH_UNAVAILABLE' };
    return { status: 500, code: 'AUTH_INTERNAL_ERROR', message: 'Sign-in could not be completed. Please try again shortly.', retryable: false };
  }
  return null;
}
