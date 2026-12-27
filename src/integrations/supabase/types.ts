export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      access_requests: {
        Row: {
          can_use_ai: boolean
          created_at: string
          display_name: string | null
          email: string | null
          granted_role: Database["public"]["Enums"]["app_role"] | null
          id: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          user_id: string
        }
        Insert: {
          can_use_ai?: boolean
          created_at?: string
          display_name?: string | null
          email?: string | null
          granted_role?: Database["public"]["Enums"]["app_role"] | null
          id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          user_id: string
        }
        Update: {
          can_use_ai?: boolean
          created_at?: string
          display_name?: string | null
          email?: string | null
          granted_role?: Database["public"]["Enums"]["app_role"] | null
          id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      admin_notification_settings: {
        Row: {
          id: boolean
          notify_comments: boolean
          notify_signups: boolean
          recipient_email: string
          updated_at: string
        }
        Insert: {
          id?: boolean
          notify_comments?: boolean
          notify_signups?: boolean
          recipient_email?: string
          updated_at?: string
        }
        Update: {
          id?: boolean
          notify_comments?: boolean
          notify_signups?: boolean
          recipient_email?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_connections: {
        Row: {
          account: string
          api_key: string
          connected_at: string
          provider_id: string
          status: string
          updated_at: string
        }
        Insert: {
          account: string
          api_key: string
          connected_at?: string
          provider_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          account?: string
          api_key?: string
          connected_at?: string
          provider_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_prompts: {
        Row: {
          body: string
          created_at: string
          id: string
          module: string
          title: string
          updated_at: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          module: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          module?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      cities: {
        Row: {
          address: string | null
          best_season: string | null
          climate: string | null
          copied_from_city_id: string | null
          cost_level: string | null
          country: string
          cover_url: string | null
          created_at: string
          currency: string | null
          description: string | null
          dias: number | null
          google_maps_url: string | null
          google_place_id: string | null
          google_rating: number | null
          id: string
          language: string | null
          lat: number | null
          lng: number | null
          name: string
          phone: string | null
          recommended_days: number | null
          relevance: Database["public"]["Enums"]["relevance"]
          user_id: string
          visibility: Database["public"]["Enums"]["content_visibility"]
          website: string | null
        }
        Insert: {
          address?: string | null
          best_season?: string | null
          climate?: string | null
          copied_from_city_id?: string | null
          cost_level?: string | null
          country: string
          cover_url?: string | null
          created_at?: string
          currency?: string | null
          description?: string | null
          dias?: number | null
          google_maps_url?: string | null
          google_place_id?: string | null
          google_rating?: number | null
          id?: string
          language?: string | null
          lat?: number | null
          lng?: number | null
          name: string
          phone?: string | null
          recommended_days?: number | null
          relevance?: Database["public"]["Enums"]["relevance"]
          user_id: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
          website?: string | null
        }
        Update: {
          address?: string | null
          best_season?: string | null
          climate?: string | null
          copied_from_city_id?: string | null
          cost_level?: string | null
          country?: string
          cover_url?: string | null
          created_at?: string
          currency?: string | null
          description?: string | null
          dias?: number | null
          google_maps_url?: string | null
          google_place_id?: string | null
          google_rating?: number | null
          id?: string
          language?: string | null
          lat?: number | null
          lng?: number | null
          name?: string
          phone?: string | null
          recommended_days?: number | null
          relevance?: Database["public"]["Enums"]["relevance"]
          user_id?: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cities_copied_from_city_id_fkey"
            columns: ["copied_from_city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
        ]
      }
      city_route_days: {
        Row: {
          created_at: string
          day_number: number
          id: string
          notes: string | null
          route_id: string
          title: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          day_number: number
          id?: string
          notes?: string | null
          route_id: string
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          day_number?: number
          id?: string
          notes?: string | null
          route_id?: string
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "city_route_days_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "city_routes"
            referencedColumns: ["id"]
          },
        ]
      }
      city_route_stops: {
        Row: {
          comentario: string | null
          coste_estimado: number | null
          created_at: string
          day_id: string
          duracion_min: number | null
          hora_prevista: string | null
          hotel_id: string | null
          id: string
          place_id: string | null
          position: number
          restaurant_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          comentario?: string | null
          coste_estimado?: number | null
          created_at?: string
          day_id: string
          duracion_min?: number | null
          hora_prevista?: string | null
          hotel_id?: string | null
          id?: string
          place_id?: string | null
          position?: number
          restaurant_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          comentario?: string | null
          coste_estimado?: number | null
          created_at?: string
          day_id?: string
          duracion_min?: number | null
          hora_prevista?: string | null
          hotel_id?: string | null
          id?: string
          place_id?: string | null
          position?: number
          restaurant_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "city_route_stops_day_id_fkey"
            columns: ["day_id"]
            isOneToOne: false
            referencedRelation: "city_route_days"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "city_route_stops_hotel_id_fkey"
            columns: ["hotel_id"]
            isOneToOne: false
            referencedRelation: "hotels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "city_route_stops_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "city_route_stops_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      city_routes: {
        Row: {
          city_id: string
          created_at: string
          generated_by_ai: boolean
          id: string
          notes: string | null
          num_days: number
          position: number
          title: string
          trip_id: string | null
          updated_at: string
          user_id: string
          visibility: Database["public"]["Enums"]["content_visibility"]
        }
        Insert: {
          city_id: string
          created_at?: string
          generated_by_ai?: boolean
          id?: string
          notes?: string | null
          num_days?: number
          position?: number
          title: string
          trip_id?: string | null
          updated_at?: string
          user_id: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
        }
        Update: {
          city_id?: string
          created_at?: string
          generated_by_ai?: boolean
          id?: string
          notes?: string | null
          num_days?: number
          position?: number
          title?: string
          trip_id?: string | null
          updated_at?: string
          user_id?: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "city_routes_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "city_routes_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      comments: {
        Row: {
          author_name: string
          body: string
          city_id: string | null
          created_at: string
          id: string
          is_public: boolean
          parent_id: string | null
          place_id: string | null
          target_id: string | null
          target_type: string | null
          trip_id: string | null
          updated_at: string
        }
        Insert: {
          author_name: string
          body: string
          city_id?: string | null
          created_at?: string
          id?: string
          is_public?: boolean
          parent_id?: string | null
          place_id?: string | null
          target_id?: string | null
          target_type?: string | null
          trip_id?: string | null
          updated_at?: string
        }
        Update: {
          author_name?: string
          body?: string
          city_id?: string | null
          created_at?: string
          id?: string
          is_public?: boolean
          parent_id?: string | null
          place_id?: string | null
          target_id?: string | null
          target_type?: string | null
          trip_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "comments_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      content_likes: {
        Row: {
          created_at: string
          id: string
          session_key: string
          target_id: string
          target_type: string
        }
        Insert: {
          created_at?: string
          id?: string
          session_key: string
          target_id: string
          target_type: string
        }
        Update: {
          created_at?: string
          id?: string
          session_key?: string
          target_id?: string
          target_type?: string
        }
        Relationships: []
      }
      home_featured_content: {
        Row: {
          content_id: string
          content_type: string
          created_at: string
          id: string
          slot: number
          updated_at: string
        }
        Insert: {
          content_id: string
          content_type: string
          created_at?: string
          id?: string
          slot: number
          updated_at?: string
        }
        Update: {
          content_id?: string
          content_type?: string
          created_at?: string
          id?: string
          slot?: number
          updated_at?: string
        }
        Relationships: []
      }
      home_media: {
        Row: {
          button_pulse: boolean
          created_at: string
          created_by: string
          display_target: string
          id: string
          media_type: string
          show_in_guide: boolean
          show_on_home: boolean
          storage_path: string
          updated_at: string
        }
        Insert: {
          button_pulse?: boolean
          created_at?: string
          created_by: string
          display_target?: string
          id?: string
          media_type: string
          show_in_guide?: boolean
          show_on_home?: boolean
          storage_path: string
          updated_at?: string
        }
        Update: {
          button_pulse?: boolean
          created_at?: string
          created_by?: string
          display_target?: string
          id?: string
          media_type?: string
          show_in_guide?: boolean
          show_on_home?: boolean
          storage_path?: string
          updated_at?: string
        }
        Relationships: []
      }
      home_media_settings: {
        Row: {
          button_pulse: boolean
          comments_hide_comments: boolean
          comments_likes_rows: number
          country_figure_icons: Json
          floating_back_enabled: boolean
          floating_home_enabled: boolean
          hide_country_data: boolean
          icon_menu_pulse: boolean
          id: boolean
          show_country_figures_mobile: boolean
          show_country_figures_web: boolean
          show_place_photos: boolean
          show_place_posts: boolean
          updated_at: string
          welcome_button_label: string
          welcome_content_id: string | null
          welcome_content_type: string
          welcome_route: string | null
          welcome_route_format: string
        }
        Insert: {
          button_pulse?: boolean
          comments_hide_comments?: boolean
          comments_likes_rows?: number
          country_figure_icons?: Json
          floating_back_enabled?: boolean
          floating_home_enabled?: boolean
          hide_country_data?: boolean
          icon_menu_pulse?: boolean
          id?: boolean
          show_country_figures_mobile?: boolean
          show_country_figures_web?: boolean
          show_place_photos?: boolean
          show_place_posts?: boolean
          updated_at?: string
          welcome_button_label?: string
          welcome_content_id?: string | null
          welcome_content_type?: string
          welcome_route?: string | null
          welcome_route_format?: string
        }
        Update: {
          button_pulse?: boolean
          comments_hide_comments?: boolean
          comments_likes_rows?: number
          country_figure_icons?: Json
          floating_back_enabled?: boolean
          floating_home_enabled?: boolean
          hide_country_data?: boolean
          icon_menu_pulse?: boolean
          id?: boolean
          show_country_figures_mobile?: boolean
          show_country_figures_web?: boolean
          show_place_photos?: boolean
          show_place_posts?: boolean
          updated_at?: string
          welcome_button_label?: string
          welcome_content_id?: string | null
          welcome_content_type?: string
          welcome_route?: string | null
          welcome_route_format?: string
        }
        Relationships: []
      }
      hotels: {
        Row: {
          address: string | null
          booking_url: string | null
          check_in: string | null
          check_out: string | null
          city_id: string | null
          created_at: string
          enlace_busqueda_booking: string | null
          estado_reserva:
            | Database["public"]["Enums"]["reservation_status"]
            | null
          google_maps_url: string | null
          google_place_id: string | null
          google_rating: number | null
          id: string
          lat: number | null
          lng: number | null
          localizador_reserva: string | null
          name: string
          notes: string | null
          numero_noches: number | null
          phone: string | null
          price: number | null
          rating: number | null
          relevance: Database["public"]["Enums"]["relevance"]
          trip_id: string | null
          user_id: string
          visibility: Database["public"]["Enums"]["content_visibility"]
          visited: boolean
          website: string | null
          zona_recomendada: string | null
        }
        Insert: {
          address?: string | null
          booking_url?: string | null
          check_in?: string | null
          check_out?: string | null
          city_id?: string | null
          created_at?: string
          enlace_busqueda_booking?: string | null
          estado_reserva?:
            | Database["public"]["Enums"]["reservation_status"]
            | null
          google_maps_url?: string | null
          google_place_id?: string | null
          google_rating?: number | null
          id?: string
          lat?: number | null
          lng?: number | null
          localizador_reserva?: string | null
          name: string
          notes?: string | null
          numero_noches?: number | null
          phone?: string | null
          price?: number | null
          rating?: number | null
          relevance?: Database["public"]["Enums"]["relevance"]
          trip_id?: string | null
          user_id: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
          visited?: boolean
          website?: string | null
          zona_recomendada?: string | null
        }
        Update: {
          address?: string | null
          booking_url?: string | null
          check_in?: string | null
          check_out?: string | null
          city_id?: string | null
          created_at?: string
          enlace_busqueda_booking?: string | null
          estado_reserva?:
            | Database["public"]["Enums"]["reservation_status"]
            | null
          google_maps_url?: string | null
          google_place_id?: string | null
          google_rating?: number | null
          id?: string
          lat?: number | null
          lng?: number | null
          localizador_reserva?: string | null
          name?: string
          notes?: string | null
          numero_noches?: number | null
          phone?: string | null
          price?: number | null
          rating?: number | null
          relevance?: Database["public"]["Enums"]["relevance"]
          trip_id?: string | null
          user_id?: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
          visited?: boolean
          website?: string | null
          zona_recomendada?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hotels_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hotels_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      instagram_embeds: {
        Row: {
          caption: string | null
          city_id: string | null
          city_name: string | null
          country: string | null
          created_at: string
          id: string
          is_favorite: boolean
          site_id: string | null
          site_name: string | null
          site_type: string | null
          taken_at: string | null
          trip_id: string | null
          url: string
          user_id: string
          visibility: Database["public"]["Enums"]["content_visibility"]
        }
        Insert: {
          caption?: string | null
          city_id?: string | null
          city_name?: string | null
          country?: string | null
          created_at?: string
          id?: string
          is_favorite?: boolean
          site_id?: string | null
          site_name?: string | null
          site_type?: string | null
          taken_at?: string | null
          trip_id?: string | null
          url: string
          user_id: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
        }
        Update: {
          caption?: string | null
          city_id?: string | null
          city_name?: string | null
          country?: string | null
          created_at?: string
          id?: string
          is_favorite?: boolean
          site_id?: string | null
          site_name?: string | null
          site_type?: string | null
          taken_at?: string | null
          trip_id?: string | null
          url?: string
          user_id?: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "instagram_embeds_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instagram_embeds_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      photos: {
        Row: {
          caption: string | null
          category: Database["public"]["Enums"]["photo_category"] | null
          city_id: string | null
          city_name: string | null
          country: string | null
          created_at: string
          file_name: string | null
          id: string
          is_cover: boolean
          is_favorite: boolean
          lat: number | null
          lng: number | null
          site_id: string | null
          site_name: string | null
          site_type: string | null
          storage_path: string
          taken_at: string | null
          trip_id: string | null
          url: string
          user_id: string
          visibility: Database["public"]["Enums"]["content_visibility"]
        }
        Insert: {
          caption?: string | null
          category?: Database["public"]["Enums"]["photo_category"] | null
          city_id?: string | null
          city_name?: string | null
          country?: string | null
          created_at?: string
          file_name?: string | null
          id?: string
          is_cover?: boolean
          is_favorite?: boolean
          lat?: number | null
          lng?: number | null
          site_id?: string | null
          site_name?: string | null
          site_type?: string | null
          storage_path: string
          taken_at?: string | null
          trip_id?: string | null
          url: string
          user_id: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
        }
        Update: {
          caption?: string | null
          category?: Database["public"]["Enums"]["photo_category"] | null
          city_id?: string | null
          city_name?: string | null
          country?: string | null
          created_at?: string
          file_name?: string | null
          id?: string
          is_cover?: boolean
          is_favorite?: boolean
          lat?: number | null
          lng?: number | null
          site_id?: string | null
          site_name?: string | null
          site_type?: string | null
          storage_path?: string
          taken_at?: string | null
          trip_id?: string | null
          url?: string
          user_id?: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "photos_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "photos_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      places: {
        Row: {
          address: string | null
          categoria: string | null
          category: Database["public"]["Enums"]["place_category"]
          city_id: string | null
          copied_from_place_id: string | null
          coste_estimado: number | null
          cover_url: string | null
          created_at: string
          description: string | null
          dia_recomendado: number | null
          duracion_estimada_min: number | null
          google_maps_url: string | null
          google_place_id: string | null
          google_rating: number | null
          horario_visita: string | null
          id: string
          lat: number | null
          lng: number | null
          motivo_visita: string | null
          name: string
          phone: string | null
          prioridad: number | null
          rating: number | null
          relevance: Database["public"]["Enums"]["relevance"]
          requiere_reserva: boolean | null
          trip_id: string | null
          user_id: string
          visibility: Database["public"]["Enums"]["content_visibility"]
          visited: boolean
          website: string | null
        }
        Insert: {
          address?: string | null
          categoria?: string | null
          category?: Database["public"]["Enums"]["place_category"]
          city_id?: string | null
          copied_from_place_id?: string | null
          coste_estimado?: number | null
          cover_url?: string | null
          created_at?: string
          description?: string | null
          dia_recomendado?: number | null
          duracion_estimada_min?: number | null
          google_maps_url?: string | null
          google_place_id?: string | null
          google_rating?: number | null
          horario_visita?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          motivo_visita?: string | null
          name: string
          phone?: string | null
          prioridad?: number | null
          rating?: number | null
          relevance?: Database["public"]["Enums"]["relevance"]
          requiere_reserva?: boolean | null
          trip_id?: string | null
          user_id: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
          visited?: boolean
          website?: string | null
        }
        Update: {
          address?: string | null
          categoria?: string | null
          category?: Database["public"]["Enums"]["place_category"]
          city_id?: string | null
          copied_from_place_id?: string | null
          coste_estimado?: number | null
          cover_url?: string | null
          created_at?: string
          description?: string | null
          dia_recomendado?: number | null
          duracion_estimada_min?: number | null
          google_maps_url?: string | null
          google_place_id?: string | null
          google_rating?: number | null
          horario_visita?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          motivo_visita?: string | null
          name?: string
          phone?: string | null
          prioridad?: number | null
          rating?: number | null
          relevance?: Database["public"]["Enums"]["relevance"]
          requiere_reserva?: boolean | null
          trip_id?: string | null
          user_id?: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
          visited?: boolean
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "places_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "places_copied_from_place_id_fkey"
            columns: ["copied_from_place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "places_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          bio: string | null
          birth_city: string | null
          birth_date: string | null
          country: string | null
          created_at: string
          display_name: string | null
          id: string
          km_andando: number
          km_autobus: number
          km_barco: number
          km_bicicleta: number
          km_coche: number
          km_metro: number
          km_tren: number
          public_passport: boolean
          public_profile: boolean
          residence_city: string | null
          residence_country: string | null
          residence_records: Json
          social_links: Json | null
          transport_records: Json
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          birth_city?: string | null
          birth_date?: string | null
          country?: string | null
          created_at?: string
          display_name?: string | null
          id: string
          km_andando?: number
          km_autobus?: number
          km_barco?: number
          km_bicicleta?: number
          km_coche?: number
          km_metro?: number
          km_tren?: number
          public_passport?: boolean
          public_profile?: boolean
          residence_city?: string | null
          residence_country?: string | null
          residence_records?: Json
          social_links?: Json | null
          transport_records?: Json
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          birth_city?: string | null
          birth_date?: string | null
          country?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          km_andando?: number
          km_autobus?: number
          km_barco?: number
          km_bicicleta?: number
          km_coche?: number
          km_metro?: number
          km_tren?: number
          public_passport?: boolean
          public_profile?: boolean
          residence_city?: string | null
          residence_country?: string | null
          residence_records?: Json
          social_links?: Json | null
          transport_records?: Json
          updated_at?: string
        }
        Relationships: []
      }
      resource_access: {
        Row: {
          created_at: string
          grantee_user_id: string
          id: string
          owner_user_id: string
          resource_id: string
          resource_type: Database["public"]["Enums"]["shareable_resource_type"]
        }
        Insert: {
          created_at?: string
          grantee_user_id: string
          id?: string
          owner_user_id: string
          resource_id: string
          resource_type: Database["public"]["Enums"]["shareable_resource_type"]
        }
        Update: {
          created_at?: string
          grantee_user_id?: string
          id?: string
          owner_user_id?: string
          resource_id?: string
          resource_type?: Database["public"]["Enums"]["shareable_resource_type"]
        }
        Relationships: []
      }
      restaurants: {
        Row: {
          address: string | null
          city_id: string | null
          coste_estimado: number | null
          created_at: string
          cuisine: string | null
          description: string | null
          google_maps_url: string | null
          google_place_id: string | null
          google_rating: number | null
          horario: string | null
          id: string
          lat: number | null
          lng: number | null
          motivo_visita: string | null
          name: string
          notes: string | null
          phone: string | null
          price_level: string | null
          rating: number | null
          relevance: Database["public"]["Enums"]["relevance"]
          trip_id: string | null
          user_id: string
          visibility: Database["public"]["Enums"]["content_visibility"]
          visited: boolean
          website: string | null
        }
        Insert: {
          address?: string | null
          city_id?: string | null
          coste_estimado?: number | null
          created_at?: string
          cuisine?: string | null
          description?: string | null
          google_maps_url?: string | null
          google_place_id?: string | null
          google_rating?: number | null
          horario?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          motivo_visita?: string | null
          name: string
          notes?: string | null
          phone?: string | null
          price_level?: string | null
          rating?: number | null
          relevance?: Database["public"]["Enums"]["relevance"]
          trip_id?: string | null
          user_id: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
          visited?: boolean
          website?: string | null
        }
        Update: {
          address?: string | null
          city_id?: string | null
          coste_estimado?: number | null
          created_at?: string
          cuisine?: string | null
          description?: string | null
          google_maps_url?: string | null
          google_place_id?: string | null
          google_rating?: number | null
          horario?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          motivo_visita?: string | null
          name?: string
          notes?: string | null
          phone?: string | null
          price_level?: string | null
          rating?: number | null
          relevance?: Database["public"]["Enums"]["relevance"]
          trip_id?: string | null
          user_id?: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
          visited?: boolean
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "restaurants_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "restaurants_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      transports: {
        Row: {
          city_destino_id: string | null
          city_origen_id: string | null
          compania_operadora: string | null
          coste_estimado: number | null
          created_at: string
          duracion_estimada_min: number | null
          enlace_reserva: string | null
          estado_reserva: Database["public"]["Enums"]["reservation_status"]
          fecha_transporte: string | null
          horario_llegada: string | null
          horario_salida: string | null
          id: string
          identificador: string | null
          localizador_reserva: string | null
          lugar_llegada: string | null
          lugar_salida: string | null
          moneda: string | null
          nombre_ciudad_destino: string | null
          nombre_ciudad_origen: string | null
          observaciones: string | null
          orden: number | null
          tipo_transporte: Database["public"]["Enums"]["transport_type"]
          trip_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          city_destino_id?: string | null
          city_origen_id?: string | null
          compania_operadora?: string | null
          coste_estimado?: number | null
          created_at?: string
          duracion_estimada_min?: number | null
          enlace_reserva?: string | null
          estado_reserva?: Database["public"]["Enums"]["reservation_status"]
          fecha_transporte?: string | null
          horario_llegada?: string | null
          horario_salida?: string | null
          id?: string
          identificador?: string | null
          localizador_reserva?: string | null
          lugar_llegada?: string | null
          lugar_salida?: string | null
          moneda?: string | null
          nombre_ciudad_destino?: string | null
          nombre_ciudad_origen?: string | null
          observaciones?: string | null
          orden?: number | null
          tipo_transporte?: Database["public"]["Enums"]["transport_type"]
          trip_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          city_destino_id?: string | null
          city_origen_id?: string | null
          compania_operadora?: string | null
          coste_estimado?: number | null
          created_at?: string
          duracion_estimada_min?: number | null
          enlace_reserva?: string | null
          estado_reserva?: Database["public"]["Enums"]["reservation_status"]
          fecha_transporte?: string | null
          horario_llegada?: string | null
          horario_salida?: string | null
          id?: string
          identificador?: string | null
          localizador_reserva?: string | null
          lugar_llegada?: string | null
          lugar_salida?: string | null
          moneda?: string | null
          nombre_ciudad_destino?: string | null
          nombre_ciudad_origen?: string | null
          observaciones?: string | null
          orden?: number | null
          tipo_transporte?: Database["public"]["Enums"]["transport_type"]
          trip_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transports_city_destino_id_fkey"
            columns: ["city_destino_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transports_city_origen_id_fkey"
            columns: ["city_origen_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transports_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_budget_items: {
        Row: {
          amount_max: number | null
          amount_min: number | null
          categoria: string | null
          city_id: string | null
          concepto: string
          created_at: string
          id: string
          moneda: string | null
          nombre_ciudad: string | null
          notas: string | null
          position: number
          trip_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          amount_max?: number | null
          amount_min?: number | null
          categoria?: string | null
          city_id?: string | null
          concepto: string
          created_at?: string
          id?: string
          moneda?: string | null
          nombre_ciudad?: string | null
          notas?: string | null
          position?: number
          trip_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_max?: number | null
          amount_min?: number | null
          categoria?: string | null
          city_id?: string | null
          concepto?: string
          created_at?: string
          id?: string
          moneda?: string | null
          nombre_ciudad?: string | null
          notas?: string | null
          position?: number
          trip_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_budget_items_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_budget_items_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_cities: {
        Row: {
          city_id: string
          clima_esperado: string | null
          coste_estimado: number | null
          created_at: string
          dias_estancia: number | null
          es_pivote: boolean | null
          es_solicitada_usuario: boolean | null
          es_sugerida_ia: boolean | null
          fecha_llegada: string | null
          fecha_salida: string | null
          id: string
          moneda: string | null
          noches_pernocta: number | null
          notes: string | null
          observaciones: string | null
          position: number
          tiene_alojamiento_propio: boolean | null
          tipo_alojamiento:
            | Database["public"]["Enums"]["accommodation_type"]
            | null
          trip_id: string
        }
        Insert: {
          city_id: string
          clima_esperado?: string | null
          coste_estimado?: number | null
          created_at?: string
          dias_estancia?: number | null
          es_pivote?: boolean | null
          es_solicitada_usuario?: boolean | null
          es_sugerida_ia?: boolean | null
          fecha_llegada?: string | null
          fecha_salida?: string | null
          id?: string
          moneda?: string | null
          noches_pernocta?: number | null
          notes?: string | null
          observaciones?: string | null
          position?: number
          tiene_alojamiento_propio?: boolean | null
          tipo_alojamiento?:
            | Database["public"]["Enums"]["accommodation_type"]
            | null
          trip_id: string
        }
        Update: {
          city_id?: string
          clima_esperado?: string | null
          coste_estimado?: number | null
          created_at?: string
          dias_estancia?: number | null
          es_pivote?: boolean | null
          es_solicitada_usuario?: boolean | null
          es_sugerida_ia?: boolean | null
          fecha_llegada?: string | null
          fecha_salida?: string | null
          id?: string
          moneda?: string | null
          noches_pernocta?: number | null
          notes?: string | null
          observaciones?: string | null
          position?: number
          tiene_alojamiento_propio?: boolean | null
          tipo_alojamiento?:
            | Database["public"]["Enums"]["accommodation_type"]
            | null
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_cities_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_cities_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trips: {
        Row: {
          budget: number | null
          ciudad_destino: string | null
          ciudad_origen: string | null
          copied_from_trip_id: string | null
          countries: string[]
          cover_url: string | null
          created_at: string
          description: string | null
          diferencia_presupuesto: number | null
          docs_generated_at: string | null
          end_date: string | null
          estado: string | null
          fecha_generacion: string | null
          id: string
          km_avion: number
          medio_transporte_principal:
            | Database["public"]["Enums"]["main_transport"]
            | null
          moneda: string | null
          name: string
          numero_dias: number | null
          numero_viajeros: number | null
          observaciones: string | null
          origen_igual_destino: boolean | null
          pdf_storage_path: string | null
          presupuesto_estimado: number | null
          presupuesto_usuario: number | null
          propuesta_ia_json: Json | null
          propuesta_ia_texto: string | null
          relevance: Database["public"]["Enums"]["relevance"]
          start_date: string | null
          status: Database["public"]["Enums"]["trip_status"]
          tags: string[]
          updated_at: string
          user_id: string
          veces_visitado: number
          visibility: Database["public"]["Enums"]["content_visibility"]
          word_storage_path: string | null
          zona_geografica: string | null
        }
        Insert: {
          budget?: number | null
          ciudad_destino?: string | null
          ciudad_origen?: string | null
          copied_from_trip_id?: string | null
          countries?: string[]
          cover_url?: string | null
          created_at?: string
          description?: string | null
          diferencia_presupuesto?: number | null
          docs_generated_at?: string | null
          end_date?: string | null
          estado?: string | null
          fecha_generacion?: string | null
          id?: string
          km_avion?: number
          medio_transporte_principal?:
            | Database["public"]["Enums"]["main_transport"]
            | null
          moneda?: string | null
          name: string
          numero_dias?: number | null
          numero_viajeros?: number | null
          observaciones?: string | null
          origen_igual_destino?: boolean | null
          pdf_storage_path?: string | null
          presupuesto_estimado?: number | null
          presupuesto_usuario?: number | null
          propuesta_ia_json?: Json | null
          propuesta_ia_texto?: string | null
          relevance?: Database["public"]["Enums"]["relevance"]
          start_date?: string | null
          status?: Database["public"]["Enums"]["trip_status"]
          tags?: string[]
          updated_at?: string
          user_id: string
          veces_visitado?: number
          visibility?: Database["public"]["Enums"]["content_visibility"]
          word_storage_path?: string | null
          zona_geografica?: string | null
        }
        Update: {
          budget?: number | null
          ciudad_destino?: string | null
          ciudad_origen?: string | null
          copied_from_trip_id?: string | null
          countries?: string[]
          cover_url?: string | null
          created_at?: string
          description?: string | null
          diferencia_presupuesto?: number | null
          docs_generated_at?: string | null
          end_date?: string | null
          estado?: string | null
          fecha_generacion?: string | null
          id?: string
          km_avion?: number
          medio_transporte_principal?:
            | Database["public"]["Enums"]["main_transport"]
            | null
          moneda?: string | null
          name?: string
          numero_dias?: number | null
          numero_viajeros?: number | null
          observaciones?: string | null
          origen_igual_destino?: boolean | null
          pdf_storage_path?: string | null
          presupuesto_estimado?: number | null
          presupuesto_usuario?: number | null
          propuesta_ia_json?: Json | null
          propuesta_ia_texto?: string | null
          relevance?: Database["public"]["Enums"]["relevance"]
          start_date?: string | null
          status?: Database["public"]["Enums"]["trip_status"]
          tags?: string[]
          updated_at?: string
          user_id?: string
          veces_visitado?: number
          visibility?: Database["public"]["Enums"]["content_visibility"]
          word_storage_path?: string | null
          zona_geografica?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trips_copied_from_trip_id_fkey"
            columns: ["copied_from_trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      user_favorites: {
        Row: {
          created_at: string
          id: string
          target_id: string
          target_type: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          target_id: string
          target_type: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          target_id?: string
          target_type?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      city_first_visits: {
        Args: { _city_ids: string[] }
        Returns: {
          city_id: string
          pos: number
          start_date: string
        }[]
      }
      get_like_state: {
        Args: { _session_key: string; _target_id: string; _target_type: string }
        Returns: {
          liked: boolean
          likes: number
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      photo_name_part: { Args: { _v: string }; Returns: string }
      popular_like_counts: {
        Args: never
        Returns: {
          likes: number
          target_id: string
          target_type: string
        }[]
      }
      public_gallery_favorite_ids: {
        Args: never
        Returns: {
          target_id: string
          target_type: string
        }[]
      }
      recalc_trip_budget_totals: {
        Args: { _trip_id: string }
        Returns: undefined
      }
      review_access_request: {
        Args: {
          _decision: string
          _request_id: string
          _role?: Database["public"]["Enums"]["app_role"]
        }
        Returns: undefined
      }
      search_profile_names: {
        Args: { _q: string }
        Returns: {
          display_name: string
          id: string
        }[]
      }
      set_ai_permission: {
        Args: { _enabled: boolean; _user_id: string }
        Returns: undefined
      }
      toggle_like: {
        Args: { _session_key: string; _target_id: string; _target_type: string }
        Returns: boolean
      }
    }
    Enums: {
      accommodation_type:
        | "hotel"
        | "apartment"
        | "own"
        | "friends_family"
        | "undefined"
      app_role: "admin" | "collaborator" | "reader"
      content_visibility: "private" | "public"
      main_transport: "public" | "own"
      photo_category:
        | "monument"
        | "food"
        | "nature"
        | "museum"
        | "beach"
        | "experience"
        | "other"
      place_category:
        | "Aeropuerto"
        | "Comercio"
        | "Estación"
        | "Mercado"
        | "Mirador"
        | "Monumento"
        | "Museo"
        | "Naturaleza"
        | "Ocio nocturno"
        | "Otro"
        | "Parque"
        | "Playa"
        | "Templos"
        | "Zona arqueológica"
        | "Paseos y plazas"
      relevance:
        | "imprescindible"
        | "muy_interesante"
        | "interesante"
        | "recomendable"
        | "otros"
      reservation_status:
        | "pending"
        | "not_required"
        | "searched"
        | "preselected"
        | "booked"
        | "cancelled"
      shareable_resource_type:
        | "trip"
        | "city"
        | "photo"
        | "place"
        | "restaurant"
        | "hotel"
      transport_type:
        | "own_car"
        | "rental_car"
        | "train"
        | "bus"
        | "flight"
        | "ferry"
        | "metro"
        | "taxi"
        | "shared"
        | "other"
      trip_status: "planned" | "ongoing" | "finished"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      accommodation_type: [
        "hotel",
        "apartment",
        "own",
        "friends_family",
        "undefined",
      ],
      app_role: ["admin", "collaborator", "reader"],
      content_visibility: ["private", "public"],
      main_transport: ["public", "own"],
      photo_category: [
        "monument",
        "food",
        "nature",
        "museum",
        "beach",
        "experience",
        "other",
      ],
      place_category: [
        "Aeropuerto",
        "Comercio",
        "Estación",
        "Mercado",
        "Mirador",
        "Monumento",
        "Museo",
        "Naturaleza",
        "Ocio nocturno",
        "Otro",
        "Parque",
        "Playa",
        "Templos",
        "Zona arqueológica",
        "Paseos y plazas",
      ],
      relevance: [
        "imprescindible",
        "muy_interesante",
        "interesante",
        "recomendable",
        "otros",
      ],
      reservation_status: [
        "pending",
        "not_required",
        "searched",
        "preselected",
        "booked",
        "cancelled",
      ],
      shareable_resource_type: [
        "trip",
        "city",
        "photo",
        "place",
        "restaurant",
        "hotel",
      ],
      transport_type: [
        "own_car",
        "rental_car",
        "train",
        "bus",
        "flight",
        "ferry",
        "metro",
        "taxi",
        "shared",
        "other",
      ],
      trip_status: ["planned", "ongoing", "finished"],
    },
  },
} as const
