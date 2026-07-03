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
          cost_level: string | null
          country: string
          cover_url: string | null
          created_at: string
          currency: string | null
          description: string | null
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
          cost_level?: string | null
          country: string
          cover_url?: string | null
          created_at?: string
          currency?: string | null
          description?: string | null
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
          cost_level?: string | null
          country?: string
          cover_url?: string | null
          created_at?: string
          currency?: string | null
          description?: string | null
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
          google_maps_url: string | null
          google_place_id: string | null
          google_rating: number | null
          id: string
          lat: number | null
          lng: number | null
          name: string
          notes: string | null
          phone: string | null
          price: number | null
          rating: number | null
          relevance: Database["public"]["Enums"]["relevance"]
          user_id: string
          visibility: Database["public"]["Enums"]["content_visibility"]
          website: string | null
        }
        Insert: {
          address?: string | null
          booking_url?: string | null
          check_in?: string | null
          check_out?: string | null
          city_id?: string | null
          created_at?: string
          google_maps_url?: string | null
          google_place_id?: string | null
          google_rating?: number | null
          id?: string
          lat?: number | null
          lng?: number | null
          name: string
          notes?: string | null
          phone?: string | null
          price?: number | null
          rating?: number | null
          relevance?: Database["public"]["Enums"]["relevance"]
          user_id: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
          website?: string | null
        }
        Update: {
          address?: string | null
          booking_url?: string | null
          check_in?: string | null
          check_out?: string | null
          city_id?: string | null
          created_at?: string
          google_maps_url?: string | null
          google_place_id?: string | null
          google_rating?: number | null
          id?: string
          lat?: number | null
          lng?: number | null
          name?: string
          notes?: string | null
          phone?: string | null
          price?: number | null
          rating?: number | null
          relevance?: Database["public"]["Enums"]["relevance"]
          user_id?: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hotels_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
        ]
      }
      instagram_embeds: {
        Row: {
          caption: string | null
          city_id: string | null
          created_at: string
          id: string
          trip_id: string | null
          url: string
          user_id: string
          visibility: Database["public"]["Enums"]["content_visibility"]
        }
        Insert: {
          caption?: string | null
          city_id?: string | null
          created_at?: string
          id?: string
          trip_id?: string | null
          url: string
          user_id: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
        }
        Update: {
          caption?: string | null
          city_id?: string | null
          created_at?: string
          id?: string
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
          created_at: string
          id: string
          is_cover: boolean
          is_favorite: boolean
          lat: number | null
          lng: number | null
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
          created_at?: string
          id?: string
          is_cover?: boolean
          is_favorite?: boolean
          lat?: number | null
          lng?: number | null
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
          created_at?: string
          id?: string
          is_cover?: boolean
          is_favorite?: boolean
          lat?: number | null
          lng?: number | null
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
          category: Database["public"]["Enums"]["place_category"]
          city_id: string | null
          cover_url: string | null
          created_at: string
          description: string | null
          google_maps_url: string | null
          google_place_id: string | null
          google_rating: number | null
          id: string
          lat: number | null
          lng: number | null
          name: string
          phone: string | null
          rating: number | null
          relevance: Database["public"]["Enums"]["relevance"]
          user_id: string
          visibility: Database["public"]["Enums"]["content_visibility"]
          visited: boolean
          website: string | null
        }
        Insert: {
          address?: string | null
          category?: Database["public"]["Enums"]["place_category"]
          city_id?: string | null
          cover_url?: string | null
          created_at?: string
          description?: string | null
          google_maps_url?: string | null
          google_place_id?: string | null
          google_rating?: number | null
          id?: string
          lat?: number | null
          lng?: number | null
          name: string
          phone?: string | null
          rating?: number | null
          relevance?: Database["public"]["Enums"]["relevance"]
          user_id: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
          visited?: boolean
          website?: string | null
        }
        Update: {
          address?: string | null
          category?: Database["public"]["Enums"]["place_category"]
          city_id?: string | null
          cover_url?: string | null
          created_at?: string
          description?: string | null
          google_maps_url?: string | null
          google_place_id?: string | null
          google_rating?: number | null
          id?: string
          lat?: number | null
          lng?: number | null
          name?: string
          phone?: string | null
          rating?: number | null
          relevance?: Database["public"]["Enums"]["relevance"]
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
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          bio: string | null
          country: string | null
          created_at: string
          display_name: string | null
          id: string
          social_links: Json | null
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          country?: string | null
          created_at?: string
          display_name?: string | null
          id: string
          social_links?: Json | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          country?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          social_links?: Json | null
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
          created_at: string
          cuisine: string | null
          google_maps_url: string | null
          google_place_id: string | null
          google_rating: number | null
          id: string
          lat: number | null
          lng: number | null
          name: string
          notes: string | null
          phone: string | null
          price_level: string | null
          rating: number | null
          relevance: Database["public"]["Enums"]["relevance"]
          user_id: string
          visibility: Database["public"]["Enums"]["content_visibility"]
          visited: boolean
          website: string | null
        }
        Insert: {
          address?: string | null
          city_id?: string | null
          created_at?: string
          cuisine?: string | null
          google_maps_url?: string | null
          google_place_id?: string | null
          google_rating?: number | null
          id?: string
          lat?: number | null
          lng?: number | null
          name: string
          notes?: string | null
          phone?: string | null
          price_level?: string | null
          rating?: number | null
          relevance?: Database["public"]["Enums"]["relevance"]
          user_id: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
          visited?: boolean
          website?: string | null
        }
        Update: {
          address?: string | null
          city_id?: string | null
          created_at?: string
          cuisine?: string | null
          google_maps_url?: string | null
          google_place_id?: string | null
          google_rating?: number | null
          id?: string
          lat?: number | null
          lng?: number | null
          name?: string
          notes?: string | null
          phone?: string | null
          price_level?: string | null
          rating?: number | null
          relevance?: Database["public"]["Enums"]["relevance"]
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
        ]
      }
      trip_cities: {
        Row: {
          city_id: string
          created_at: string
          id: string
          notes: string | null
          position: number
          trip_id: string
        }
        Insert: {
          city_id: string
          created_at?: string
          id?: string
          notes?: string | null
          position?: number
          trip_id: string
        }
        Update: {
          city_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          position?: number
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
          countries: string[]
          cover_url: string | null
          created_at: string
          description: string | null
          end_date: string | null
          id: string
          name: string
          relevance: Database["public"]["Enums"]["relevance"]
          start_date: string | null
          status: Database["public"]["Enums"]["trip_status"]
          tags: string[]
          updated_at: string
          user_id: string
          visibility: Database["public"]["Enums"]["content_visibility"]
        }
        Insert: {
          budget?: number | null
          countries?: string[]
          cover_url?: string | null
          created_at?: string
          description?: string | null
          end_date?: string | null
          id?: string
          name: string
          relevance?: Database["public"]["Enums"]["relevance"]
          start_date?: string | null
          status?: Database["public"]["Enums"]["trip_status"]
          tags?: string[]
          updated_at?: string
          user_id: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
        }
        Update: {
          budget?: number | null
          countries?: string[]
          cover_url?: string | null
          created_at?: string
          description?: string | null
          end_date?: string | null
          id?: string
          name?: string
          relevance?: Database["public"]["Enums"]["relevance"]
          start_date?: string | null
          status?: Database["public"]["Enums"]["trip_status"]
          tags?: string[]
          updated_at?: string
          user_id?: string
          visibility?: Database["public"]["Enums"]["content_visibility"]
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
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "collaborator" | "reader"
      content_visibility: "private" | "public"
      photo_category:
        | "monument"
        | "food"
        | "nature"
        | "museum"
        | "beach"
        | "experience"
        | "other"
      place_category:
        | "monument"
        | "museum"
        | "viewpoint"
        | "park"
        | "beach"
        | "market"
        | "nightlife"
        | "shop"
        | "experience"
        | "other"
      relevance:
        | "imprescindible"
        | "muy_interesante"
        | "interesante"
        | "recomendable"
        | "otros"
      shareable_resource_type:
        | "trip"
        | "city"
        | "photo"
        | "place"
        | "restaurant"
        | "hotel"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      app_role: ["admin", "collaborator", "reader"],
      content_visibility: ["private", "public"],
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
        "monument",
        "museum",
        "viewpoint",
        "park",
        "beach",
        "market",
        "nightlife",
        "shop",
        "experience",
        "other",
      ],
      relevance: [
        "imprescindible",
        "muy_interesante",
        "interesante",
        "recomendable",
        "otros",
      ],
      shareable_resource_type: [
        "trip",
        "city",
        "photo",
        "place",
        "restaurant",
        "hotel",
      ],
      trip_status: ["planned", "ongoing", "finished"],
    },
  },
} as const
