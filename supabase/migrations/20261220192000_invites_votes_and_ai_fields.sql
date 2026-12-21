ALTER TABLE public.doubts
  ADD COLUMN explanation jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN confidence text NOT NULL DEFAULT 'Demo guide · uncertain';

CREATE TABLE public.room_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms (id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  created_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (length(code) BETWEEN 6 AND 32)
);

CREATE TABLE public.helpful_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  answer_id uuid NOT NULL REFERENCES public.answers (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (answer_id, user_id)
);

CREATE TABLE public.room_invite_attempts (
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  attempted_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.room_quiz_responses (
  room_id uuid NOT NULL REFERENCES public.rooms (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  selected_option integer NOT NULL CHECK (selected_option BETWEEN 0 AND 2),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);

ALTER TABLE public.room_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.helpful_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_invite_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_quiz_responses ENABLE ROW LEVEL SECURITY;

CREATE POLICY room_invites_select_owner ON public.room_invites
  FOR SELECT TO authenticated
  USING (created_by = (SELECT auth.uid()));

CREATE POLICY helpful_votes_select_member ON public.helpful_votes
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.answers AS answer
    WHERE answer.id = helpful_votes.answer_id
      AND (
        public.is_room_member(answer.room_id)
        OR EXISTS (
          SELECT 1 FROM public.rooms AS room
          WHERE room.id = answer.room_id AND room.owner_id = (SELECT auth.uid())
        )
      )
  ));

CREATE POLICY helpful_votes_insert_own ON public.helpful_votes
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.answers AS answer
      WHERE answer.id = helpful_votes.answer_id
        AND (
          public.is_room_member(answer.room_id)
          OR EXISTS (
            SELECT 1 FROM public.rooms AS room
            WHERE room.id = answer.room_id AND room.owner_id = (SELECT auth.uid())
          )
        )
    )
  );

CREATE POLICY helpful_votes_delete_own ON public.helpful_votes
  FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY profiles_select_room_peers ON public.profiles
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.room_members AS peer
      WHERE peer.user_id = profiles.id
        AND public.is_room_member(peer.room_id)
    )
    OR EXISTS (
      SELECT 1 FROM public.rooms AS room
      WHERE room.owner_id = profiles.id
        AND public.is_room_member(room.id)
    )
    OR EXISTS (
      SELECT 1
      FROM public.room_members AS member
      JOIN public.rooms AS room ON room.id = member.room_id
      WHERE member.user_id = profiles.id
        AND room.owner_id = (SELECT auth.uid())
    )
  );

CREATE POLICY room_members_delete_self ON public.room_members
  FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY room_quiz_responses_select_member ON public.room_quiz_responses
  FOR SELECT TO authenticated
  USING (public.is_room_member(room_id) OR EXISTS (
    SELECT 1 FROM public.rooms AS room
    WHERE room.id = room_id AND room.owner_id = (SELECT auth.uid())
  ));

CREATE POLICY room_quiz_responses_insert_self ON public.room_quiz_responses
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (
      public.is_room_member(room_id)
      OR EXISTS (
        SELECT 1 FROM public.rooms AS room
        WHERE room.id = room_quiz_responses.room_id
          AND room.owner_id = (SELECT auth.uid())
      )
    )
  );

CREATE OR REPLACE FUNCTION public.create_room_invite(
  target_room_id uuid,
  lifetime_hours integer DEFAULT 24
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  invite_code text;
  room_owner uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF lifetime_hours NOT IN (1, 6, 24, 72, 168) THEN
    RAISE EXCEPTION 'Invalid invite lifetime';
  END IF;
  SELECT owner_id INTO room_owner
  FROM public.rooms
  WHERE id = target_room_id;
  IF room_owner IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Only the room owner can create invites';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(auth.uid()::text));
  IF (
    SELECT count(*) FROM public.room_invites
    WHERE created_by = auth.uid()
      AND created_at > now() - interval '1 hour'
  ) >= 5 THEN
    RAISE EXCEPTION 'Too many invites; try again later';
  END IF;
  UPDATE public.room_invites
  SET revoked_at = now()
  WHERE room_id = target_room_id AND revoked_at IS NULL;
  LOOP
    invite_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    BEGIN
      INSERT INTO public.room_invites (room_id, code, created_by, expires_at)
      VALUES (target_room_id, invite_code, auth.uid(), now() + make_interval(hours => lifetime_hours));
      RETURN invite_code;
    EXCEPTION WHEN unique_violation THEN
      CONTINUE;
    END;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_room_invites(target_room_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.rooms
    WHERE id = target_room_id AND owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Only the room owner can revoke invites';
  END IF;
  UPDATE public.room_invites SET revoked_at = now()
  WHERE room_id = target_room_id AND revoked_at IS NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_room_with_invite(invite_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  invite public.room_invites%ROWTYPE;
  recent_attempts integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(auth.uid()::text));
  INSERT INTO public.room_invite_attempts (user_id) VALUES (auth.uid());
  DELETE FROM public.room_invite_attempts
  WHERE user_id = auth.uid() AND attempted_at < now() - interval '1 hour';
  SELECT count(*) INTO recent_attempts
  FROM public.room_invite_attempts
  WHERE user_id = auth.uid() AND attempted_at > now() - interval '1 hour';
  IF recent_attempts > 10 THEN
    RETURN jsonb_build_object('error', 'rate_limited');
  END IF;
  SELECT * INTO invite FROM public.room_invites
  WHERE code = upper(trim($1))
  ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'invalid');
  END IF;
  IF invite.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'revoked');
  END IF;
  IF invite.expires_at <= now() THEN
    RETURN jsonb_build_object('error', 'expired');
  END IF;
  INSERT INTO public.room_members (room_id, user_id)
  VALUES (invite.room_id, auth.uid())
  ON CONFLICT (room_id, user_id) DO NOTHING;
  RETURN jsonb_build_object('room_id', invite.room_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_helpful_vote(target_answer_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_room_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  SELECT room_id INTO target_room_id
  FROM public.answers WHERE id = target_answer_id;
  IF target_room_id IS NULL OR NOT public.is_room_member(target_room_id) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.rooms
      WHERE id = target_room_id AND owner_id = auth.uid()
    ) THEN
      RAISE EXCEPTION 'Room membership required';
    END IF;
  END IF;
  DELETE FROM public.helpful_votes
  WHERE answer_id = target_answer_id AND user_id = auth.uid();
  IF FOUND THEN RETURN false; END IF;
  INSERT INTO public.helpful_votes (answer_id, user_id)
  VALUES (target_answer_id, auth.uid());
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_room_create_rate_limit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(NEW.owner_id::text));
  IF (
    SELECT count(*) FROM public.rooms
    WHERE owner_id = NEW.owner_id AND created_at > now() - interval '1 hour'
  ) >= 5 THEN
    RAISE EXCEPTION 'Too many rooms created; try again later';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER rooms_create_rate_limit
  BEFORE INSERT ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.enforce_room_create_rate_limit();

REVOKE ALL ON public.room_invites, public.helpful_votes, public.room_invite_attempts FROM anon;
GRANT SELECT ON public.room_invites, public.helpful_votes TO authenticated;
GRANT INSERT, DELETE ON public.helpful_votes TO authenticated;
REVOKE ALL ON public.room_quiz_responses FROM anon;
GRANT SELECT, INSERT ON public.room_quiz_responses TO authenticated;
REVOKE ALL ON FUNCTION public.create_room_invite(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.revoke_room_invites(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.join_room_with_invite(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.toggle_helpful_vote(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_room_invite(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_room_invites(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_room_with_invite(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_helpful_vote(uuid) TO authenticated;
