import type { NextRequest, NextResponse } from 'next/server';

export const SESSION_MAX_AGE = 30 * 24 * 60 * 60;

export function sessionCookieOptions(request: NextRequest) {
  return {
    httpOnly: true,
    secure: new URL(request.url).protocol === 'https:',
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE,
    path: '/',
  } as const;
}

export function clearSessionCookie(response: NextResponse, request: NextRequest) {
  response.cookies.set('caipo_token', '', { ...sessionCookieOptions(request), maxAge: 0, expires: new Date(0) });
}
