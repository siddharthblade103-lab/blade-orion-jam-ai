CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  display_name text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  topic text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.room_members (
  room_id uuid NOT NULL REFERENCES public.rooms (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);

CREATE TABLE public.doubts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms (id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(trim(body)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, room_id)
);

CREATE TABLE public.answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL,
  doubt_id uuid NOT NULL,
  author_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(trim(body)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (doubt_id, room_id)
    REFERENCES public.doubts (id, room_id) ON DELETE CASCADE
);

CREATE TABLE public.recaps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms (id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(trim(title)) > 0),
  body text NOT NULL CHECK (length(trim(body)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION public.is_room_member(target_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.room_members AS member
    WHERE member.room_id = $1
      AND member.user_id = (SELECT auth.uid())
  )
$$;

REVOKE ALL ON FUNCTION public.is_room_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_room_member(uuid) TO authenticated;

CREATE FUNCTION public.prevent_room_owner_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    RAISE EXCEPTION 'Room ownership cannot be changed'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER rooms_owner_immutable
  BEFORE UPDATE OF owner_id ON public.rooms
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_room_owner_change();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doubts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recaps ENABLE ROW LEVEL SECURITY;

CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));

CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY rooms_select_member ON public.rooms
  FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()) OR public.is_room_member(id));

CREATE POLICY rooms_insert_owner ON public.rooms
  FOR INSERT TO authenticated
  WITH CHECK (owner_id = (SELECT auth.uid()));

CREATE POLICY rooms_update_owner ON public.rooms
  FOR UPDATE TO authenticated
  USING (owner_id = (SELECT auth.uid()))
  WITH CHECK (owner_id = (SELECT auth.uid()));

CREATE POLICY rooms_delete_owner ON public.rooms
  FOR DELETE TO authenticated
  USING (owner_id = (SELECT auth.uid()));

CREATE POLICY room_members_select_room ON public.room_members
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR public.is_room_member(room_id)
    OR EXISTS (
      SELECT 1
      FROM public.rooms AS room
      WHERE room.id = room_members.room_id
        AND room.owner_id = (SELECT auth.uid())
    )
  );

CREATE POLICY room_members_insert_owner ON public.room_members
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id <> (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.rooms AS room
      WHERE room.id = room_members.room_id
        AND room.owner_id = (SELECT auth.uid())
    )
  );

CREATE POLICY room_members_delete_owner ON public.room_members
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.rooms AS room
      WHERE room.id = room_members.room_id
        AND room.owner_id = (SELECT auth.uid())
    )
  );

CREATE POLICY doubts_select_member ON public.doubts
  FOR SELECT TO authenticated
  USING (public.is_room_member(room_id) OR EXISTS (
    SELECT 1
    FROM public.rooms AS room
    WHERE room.id = doubts.room_id
      AND room.owner_id = (SELECT auth.uid())
  ));

CREATE POLICY doubts_insert_member ON public.doubts
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = (SELECT auth.uid())
    AND (
      public.is_room_member(room_id)
      OR EXISTS (
        SELECT 1
        FROM public.rooms AS room
        WHERE room.id = doubts.room_id
          AND room.owner_id = (SELECT auth.uid())
      )
    )
  );

CREATE POLICY doubts_update_author ON public.doubts
  FOR UPDATE TO authenticated
  USING (
    author_id = (SELECT auth.uid())
    AND (public.is_room_member(room_id) OR EXISTS (
      SELECT 1
      FROM public.rooms AS room
      WHERE room.id = doubts.room_id
        AND room.owner_id = (SELECT auth.uid())
    ))
  )
  WITH CHECK (
    author_id = (SELECT auth.uid())
    AND (public.is_room_member(room_id) OR EXISTS (
      SELECT 1
      FROM public.rooms AS room
      WHERE room.id = doubts.room_id
        AND room.owner_id = (SELECT auth.uid())
    ))
  );

CREATE POLICY doubts_delete_author ON public.doubts
  FOR DELETE TO authenticated
  USING (
    author_id = (SELECT auth.uid())
    AND (public.is_room_member(room_id) OR EXISTS (
      SELECT 1
      FROM public.rooms AS room
      WHERE room.id = doubts.room_id
        AND room.owner_id = (SELECT auth.uid())
    ))
  );

CREATE POLICY answers_select_member ON public.answers
  FOR SELECT TO authenticated
  USING (public.is_room_member(room_id) OR EXISTS (
    SELECT 1
    FROM public.rooms AS room
    WHERE room.id = answers.room_id
      AND room.owner_id = (SELECT auth.uid())
  ));

CREATE POLICY answers_insert_member ON public.answers
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = (SELECT auth.uid())
    AND (
      public.is_room_member(room_id)
      OR EXISTS (
        SELECT 1
        FROM public.rooms AS room
        WHERE room.id = answers.room_id
          AND room.owner_id = (SELECT auth.uid())
      )
    )
  );

CREATE POLICY answers_update_author ON public.answers
  FOR UPDATE TO authenticated
  USING (
    author_id = (SELECT auth.uid())
    AND (public.is_room_member(room_id) OR EXISTS (
      SELECT 1
      FROM public.rooms AS room
      WHERE room.id = answers.room_id
        AND room.owner_id = (SELECT auth.uid())
    ))
  )
  WITH CHECK (
    author_id = (SELECT auth.uid())
    AND (public.is_room_member(room_id) OR EXISTS (
      SELECT 1
      FROM public.rooms AS room
      WHERE room.id = answers.room_id
        AND room.owner_id = (SELECT auth.uid())
    ))
  );

CREATE POLICY answers_delete_author ON public.answers
  FOR DELETE TO authenticated
  USING (
    author_id = (SELECT auth.uid())
    AND (public.is_room_member(room_id) OR EXISTS (
      SELECT 1
      FROM public.rooms AS room
      WHERE room.id = answers.room_id
        AND room.owner_id = (SELECT auth.uid())
    ))
  );

CREATE POLICY recaps_select_member ON public.recaps
  FOR SELECT TO authenticated
  USING (public.is_room_member(room_id) OR EXISTS (
    SELECT 1
    FROM public.rooms AS room
    WHERE room.id = recaps.room_id
      AND room.owner_id = (SELECT auth.uid())
  ));

CREATE POLICY recaps_insert_member ON public.recaps
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND (
      public.is_room_member(room_id)
      OR EXISTS (
        SELECT 1
        FROM public.rooms AS room
        WHERE room.id = recaps.room_id
          AND room.owner_id = (SELECT auth.uid())
      )
    )
  );

CREATE POLICY recaps_update_creator ON public.recaps
  FOR UPDATE TO authenticated
  USING (
    created_by = (SELECT auth.uid())
    AND (public.is_room_member(room_id) OR EXISTS (
      SELECT 1
      FROM public.rooms AS room
      WHERE room.id = recaps.room_id
        AND room.owner_id = (SELECT auth.uid())
    ))
  )
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND (public.is_room_member(room_id) OR EXISTS (
      SELECT 1
      FROM public.rooms AS room
      WHERE room.id = recaps.room_id
        AND room.owner_id = (SELECT auth.uid())
    ))
  );

CREATE POLICY recaps_delete_creator ON public.recaps
  FOR DELETE TO authenticated
  USING (
    created_by = (SELECT auth.uid())
    AND (public.is_room_member(room_id) OR EXISTS (
      SELECT 1
      FROM public.rooms AS room
      WHERE room.id = recaps.room_id
        AND room.owner_id = (SELECT auth.uid())
    ))
  );

REVOKE ALL ON public.profiles, public.rooms, public.room_members,
  public.doubts, public.answers, public.recaps FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles, public.rooms,
  public.room_members, public.doubts, public.answers, public.recaps TO authenticated;
REVOKE UPDATE ON public.room_members FROM authenticated;
