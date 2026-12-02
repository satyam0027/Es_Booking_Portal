import { createServerClient } from '@supabase/ssr'
import { NextResponse } from 'next/server'
import { getSupabasePublicKey, getSupabaseUrl } from '@/lib/supabase/env'

/**
 * Copy refreshed auth cookies onto a redirect so the browser and server stay in sync.
 * @param {import('next/server').NextResponse} response
 * @param {import('next/server').NextResponse} supabaseResponse
 */
function carrySession(response, supabaseResponse) {
  supabaseResponse.cookies.getAll().forEach((cookie) => {
    response.cookies.set(cookie)
  })
  for (const header of ['cache-control', 'expires', 'pragma']) {
    const value = supabaseResponse.headers.get(header)
    if (value) response.headers.set(header, value)
  }
  return response
}

/** @param {import('next/server').NextRequest} request */
export async function proxy(request) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(getSupabaseUrl(), getSupabasePublicKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        supabaseResponse = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options)
        })
        Object.entries(headers || {}).forEach(([key, value]) => {
          supabaseResponse.headers.set(key, value)
        })
      },
    },
  })

  // Do not run other code between creating the client and getUser().
  const { data: { user } } = await supabase.auth.getUser()
  const pathname = request.nextUrl.pathname
  const isLogin = pathname === '/login'

  if (!user && !isLogin) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.search = ''
    return carrySession(NextResponse.redirect(url), supabaseResponse)
  }

  if (user && isLogin) {
    const url = request.nextUrl.clone()
    url.pathname = '/calendar'
    url.search = ''
    return carrySession(NextResponse.redirect(url), supabaseResponse)
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
