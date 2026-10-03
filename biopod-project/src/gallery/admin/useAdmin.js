import { useState, useEffect } from "react"
import { supabase } from "../../lab/supabase"
import { isAdmin } from "./adminData"

// { state: "loading" | "signed-out" | "not-admin" | "admin", email }
export function useAdmin() {
  const [auth, setAuth] = useState({ state: supabase ? "loading" : "signed-out", email: null })
  useEffect(() => {
    if (!supabase) return
    let cancelled = false
    const check = async (session) => {
      const email = session?.user?.email
      if (!email) { if (!cancelled) setAuth({ state: "signed-out", email: null }); return }
      const ok = await isAdmin(email)
      if (!cancelled) setAuth({ state: ok ? "admin" : "not-admin", email })
    }
    supabase.auth.getSession().then(({ data }) => check(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => { setTimeout(() => check(session), 0) })
    return () => { cancelled = true; sub.subscription.unsubscribe() }
  }, [])
  return auth
}
