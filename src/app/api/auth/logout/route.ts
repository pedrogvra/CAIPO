import { NextRequest, NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/session-cookie';

export async function POST(request: NextRequest) {
  const response = NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
  clearSessionCookie(response, request);
  return response;
}
