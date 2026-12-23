-- KwentAI Supabase Bootstrap (run once in Supabase SQL Editor after Alembic upgrade head)
-- Kept outside Alembic so local Docker Postgres and CI require no auth.users schema.
-- Safe to re-run (idempotent).

-- 1. Provision public.profiles rows with status = 'pending' when new auth.users sign up.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (id, email, display_name, status, created_at, updated_at)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(
            NEW.raw_user_meta_data ->> 'display_name',
            NEW.raw_user_meta_data ->> 'full_name',
            NEW.raw_user_meta_data ->> 'name'
        ),
        'pending',
        COALESCE(NEW.created_at, now()),
        now()
    )
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_auth_user();

-- 2. Defense-in-depth: enable RLS on all public tables with no PostgREST policies.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scan_logs ENABLE ROW LEVEL SECURITY;

-- 3. Backfill pre-existing auth.users rows so they do not hit 404 on GET /api/v1/me.
INSERT INTO public.profiles (id, email, display_name, status, created_at, updated_at)
SELECT
    u.id,
    u.email,
    COALESCE(
        u.raw_user_meta_data ->> 'display_name',
        u.raw_user_meta_data ->> 'full_name',
        u.raw_user_meta_data ->> 'name'
    ),
    'pending',
    COALESCE(u.created_at, now()),
    now()
FROM auth.users AS u
WHERE u.email IS NOT NULL
ON CONFLICT (id) DO NOTHING;
