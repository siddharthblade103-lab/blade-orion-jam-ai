export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type Table<Row, Insert, Update> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<
        {
          id: string;
          display_name: string | null;
          avatar_url: string | null;
          created_at: string;
        },
        {
          id: string;
          display_name?: string | null;
          avatar_url?: string | null;
          created_at?: string;
        },
        {
          id?: string;
          display_name?: string | null;
          avatar_url?: string | null;
          created_at?: string;
        }
      >;
      rooms: Table<
        {
          id: string;
          owner_id: string;
          name: string;
          topic: string | null;
          created_at: string;
        },
        {
          id?: string;
          owner_id: string;
          name: string;
          topic?: string | null;
          created_at?: string;
        },
        {
          id?: string;
          owner_id?: string;
          name?: string;
          topic?: string | null;
          created_at?: string;
        }
      >;
      room_members: Table<
        { room_id: string; user_id: string; joined_at: string },
        { room_id: string; user_id: string; joined_at?: string },
        { room_id?: string; user_id?: string; joined_at?: string }
      >;
      doubts: Table<
        {
          id: string;
          room_id: string;
          author_id: string;
          body: string;
          created_at: string;
        },
        {
          id?: string;
          room_id: string;
          author_id: string;
          body: string;
          created_at?: string;
        },
        {
          id?: string;
          room_id?: string;
          author_id?: string;
          body?: string;
          created_at?: string;
        }
      >;
      answers: Table<
        {
          id: string;
          room_id: string;
          doubt_id: string;
          author_id: string;
          body: string;
          created_at: string;
        },
        {
          id?: string;
          room_id: string;
          doubt_id: string;
          author_id: string;
          body: string;
          created_at?: string;
        },
        {
          id?: string;
          room_id?: string;
          doubt_id?: string;
          author_id?: string;
          body?: string;
          created_at?: string;
        }
      >;
      recaps: Table<
        {
          id: string;
          room_id: string;
          created_by: string;
          title: string;
          body: string;
          created_at: string;
        },
        {
          id?: string;
          room_id: string;
          created_by: string;
          title: string;
          body: string;
          created_at?: string;
        },
        {
          id?: string;
          room_id?: string;
          created_by?: string;
          title?: string;
          body?: string;
          created_at?: string;
        }
      >;
    };
    Views: Record<string, never>;
    Functions: {
      is_room_member: { Args: { target_room_id: string }; Returns: boolean };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
