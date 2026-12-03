// types/database.ts
// Lightweight hand-written types that mirror the schema.
// For production, generate this automatically with:
//   npx supabase gen types typescript --project-id <your-id> > types/database.ts

export type Json = string | number | boolean | null | { [key: string]: Json } | Json[]

export interface Database {
  public: {
    Tables: {
      users: {
        Row: {
          id: string
          email: string
          display_name: string
          is_admin: boolean
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['users']['Row'], 'id' | 'created_at'>
        Update: Partial<Database['public']['Tables']['users']['Insert']>
      }
      leagues: {
        Row: {
          id: string
          name: string
          commissioner_id: string
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['leagues']['Row'], 'id' | 'created_at'>
        Update: Partial<Database['public']['Tables']['leagues']['Insert']>
      }
      seasons: {
        Row: {
          id: string
          league_id: string
          name: string
          start_date: string
          end_date: string
          max_players: number
          max_roster_size: number | null
          include_oscars: boolean
          status: 'upcoming' | 'active' | 'completed'
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['seasons']['Row'], 'id' | 'created_at'>
        Update: Partial<Database['public']['Tables']['seasons']['Insert']>
      }
      teams: {
        Row: {
          id: string
          season_id: string
          user_id: string
          team_name: string
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['teams']['Row'], 'id' | 'created_at'>
        Update: Partial<Database['public']['Tables']['teams']['Insert']>
      }
      drafts: {
        Row: {
          id: string
          season_id: string
          draft_number: number
          window_start: string
          window_end: string
          rounds: number
          order_type: 'random' | 'reverse_standings' | 'manual'
          pick_seconds: number
          scheduled_at: string | null
          status: 'upcoming' | 'active' | 'completed' | 'cancelled'
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['drafts']['Row'], 'id' | 'created_at'>
        Update: Partial<Database['public']['Tables']['drafts']['Insert']>
      }
      draft_order: {
        Row: { id: string; draft_id: string; team_id: string; position: number }
        Insert: Omit<Database['public']['Tables']['draft_order']['Row'], 'id'>
        Update: Partial<Database['public']['Tables']['draft_order']['Insert']>
      }
      draft_picks: {
        Row: {
          id: string
          draft_id: string
          team_id: string
          movie_id: string
          round_number: number
          pick_number: number
          picked_at: string
        }
        Insert: Omit<Database['public']['Tables']['draft_picks']['Row'], 'id' | 'picked_at'>
        Update: Partial<Database['public']['Tables']['draft_picks']['Insert']>
      }
      movies: {
        Row: {
          id: string
          title: string
          release_date: string | null
          description: string | null
          trailer_url: string | null
          status: 'upcoming' | 'released' | 'cancelled' | 'delayed'
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['movies']['Row'], 'id' | 'created_at'>
        Update: Partial<Database['public']['Tables']['movies']['Insert']>
      }
      movie_stats: {
        Row: {
          id: string
          movie_id: string
          as_of_date: string
          box_office_m: number | null
          rt_rating: number | null
          entered_by: string
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['movie_stats']['Row'], 'id' | 'created_at'>
        Update: Partial<Database['public']['Tables']['movie_stats']['Insert']>
      }
      oscar_categories: {
        Row: { id: string; code: string; name: string; points: number }
        Insert: Omit<Database['public']['Tables']['oscar_categories']['Row'], 'id'>
        Update: Partial<Database['public']['Tables']['oscar_categories']['Insert']>
      }
      movie_oscar_wins: {
        Row: {
          id: string
          movie_id: string
          category_id: string
          ceremony_year: number
        }
        Insert: Omit<Database['public']['Tables']['movie_oscar_wins']['Row'], 'id'>
        Update: Partial<Database['public']['Tables']['movie_oscar_wins']['Insert']>
      }
      roster_slots: {
        Row: {
          id: string
          team_id: string
          movie_id: string
          draft_pick_id: string | null
          source: 'draft' | 'waiver'
          added_at: string
          dropped_at: string | null
        }
        Insert: Omit<Database['public']['Tables']['roster_slots']['Row'], 'id' | 'added_at'>
        Update: Partial<Database['public']['Tables']['roster_slots']['Insert']>
      }
      waiver_requests: {
        Row: {
          id: string
          season_id: string
          team_id: string
          drop_movie_id: string | null
          add_movie_id: string
          status: 'pending' | 'approved' | 'denied' | 'cancelled'
          submitted_at: string
          resolved_at: string | null
        }
        Insert: Omit<Database['public']['Tables']['waiver_requests']['Row'], 'id' | 'submitted_at'>
        Update: Partial<Database['public']['Tables']['waiver_requests']['Insert']>
      }
      movies_seen: {
        Row: { user_id: string; movie_id: string; seen_at: string }
        Insert: Omit<Database['public']['Tables']['movies_seen']['Row'], 'seen_at'>
        Update: Partial<Database['public']['Tables']['movies_seen']['Insert']>
      }
      audit_log: {
        Row: {
          id: string
          admin_id: string
          table_name: string
          record_id: string
          field_name: string
          old_value: string | null
          new_value: string | null
          changed_at: string
        }
        Insert: Omit<Database['public']['Tables']['audit_log']['Row'], 'id' | 'changed_at'>
        Update: never
      }
    }
    Views: {
      movie_scores: {
        Row: {
          movie_id: string
          title: string
          bo: number | null
          r: number | null
          oscar_points: number
          total_points: number | null
        }
      }
    }
  }
}