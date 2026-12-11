
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "announcement_reads": {
                  Row: {
                    "announcement_id": string,"read_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "announcement_id": string,"read_at"?: string,"user_id": string
                  }
                  Update: {
                    "announcement_id"?: string,"read_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "announcement_reads_announcement_id_fkey"
      columns: ["announcement_id"]
isOneToOne: false
      referencedRelation: "announcements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcement_reads_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"announcements": {
                  Row: {
                    "attachments": NonNullable<Json>,"body": string,"competition_id": string | null,"created_at": string,"created_by": string | null,"division_id": string | null,"event_at": string | null,"event_location": string | null,"id": string,"image_url": string | null,"is_public": boolean,"league_id": string,"organization_id": string,"pinned": boolean,"published_at": string | null,"scope": Database["public"]['Enums']["announcement_scope"],"sponsor_id": string | null,"sport_id": string | null,"team_id": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attachments"?: NonNullable<Json>,"body"?: string,"competition_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"division_id"?: string | null,"event_at"?: string | null,"event_location"?: string | null,"id"?: string,"image_url"?: string | null,"is_public"?: boolean,"league_id": string,"organization_id": string,"pinned"?: boolean,"published_at"?: string | null,"scope"?: Database["public"]['Enums']["announcement_scope"],"sponsor_id"?: string | null,"sport_id"?: string | null,"team_id"?: string | null,"title": string
                  }
                  Update: {
                    "attachments"?: NonNullable<Json>,"body"?: string,"competition_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"division_id"?: string | null,"event_at"?: string | null,"event_location"?: string | null,"id"?: string,"image_url"?: string | null,"is_public"?: boolean,"league_id"?: string,"organization_id"?: string,"pinned"?: boolean,"published_at"?: string | null,"scope"?: Database["public"]['Enums']["announcement_scope"],"sponsor_id"?: string | null,"sport_id"?: string | null,"team_id"?: string | null,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "announcements_competition_id_fkey"
      columns: ["competition_id"]
isOneToOne: false
      referencedRelation: "competitions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcements_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcements_division_id_fkey"
      columns: ["division_id"]
isOneToOne: false
      referencedRelation: "divisions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcements_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcements_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcements_sponsor_fk"
      columns: ["sponsor_id"]
isOneToOne: false
      referencedRelation: "sponsors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcements_sport_id_fkey"
      columns: ["sport_id"]
isOneToOne: false
      referencedRelation: "sports"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcements_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"data": NonNullable<Json>,"entity": string,"entity_id": string | null,"id": number,"league_id": string | null,"organization_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"data"?: NonNullable<Json>,"entity": string,"entity_id"?: string | null,"id"?: never,"league_id"?: string | null,"organization_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"data"?: NonNullable<Json>,"entity"?: string,"entity_id"?: string | null,"id"?: never,"league_id"?: string | null,"organization_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"awards": {
                  Row: {
                    "competition_id": string | null,"created_at": string,"description": string,"id": string,"league_id": string,"organization_id": string,"prize": string,"sort_order": number,"sponsor_id": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "competition_id"?: string | null,"created_at"?: string,"description"?: string,"id"?: string,"league_id": string,"organization_id": string,"prize"?: string,"sort_order"?: number,"sponsor_id"?: string | null,"title": string
                  }
                  Update: {
                    "competition_id"?: string | null,"created_at"?: string,"description"?: string,"id"?: string,"league_id"?: string,"organization_id"?: string,"prize"?: string,"sort_order"?: number,"sponsor_id"?: string | null,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "awards_competition_id_fkey"
      columns: ["competition_id"]
isOneToOne: false
      referencedRelation: "competitions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "awards_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "awards_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "awards_sponsor_id_fkey"
      columns: ["sponsor_id"]
isOneToOne: false
      referencedRelation: "sponsors"
      referencedColumns: ["id"]
    }
                  ]
                },"competitions": {
                  Row: {
                    "created_at": string,"default_venue_id": string | null,"ends_on": string | null,"entrant_type": Database["public"]['Enums']["entrant_type"],"format": Database["public"]['Enums']["competition_format"],"id": string,"league_id": string,"name": string,"organization_id": string,"registration_deadline": string | null,"registration_opens_at": string | null,"rules": NonNullable<Json>,"rules_text": string,"season_id": string | null,"sport_id": string,"starts_on": string | null,"status": Database["public"]['Enums']["competition_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"default_venue_id"?: string | null,"ends_on"?: string | null,"entrant_type"?: Database["public"]['Enums']["entrant_type"],"format"?: Database["public"]['Enums']["competition_format"],"id"?: string,"league_id": string,"name": string,"organization_id": string,"registration_deadline"?: string | null,"registration_opens_at"?: string | null,"rules"?: NonNullable<Json>,"rules_text"?: string,"season_id"?: string | null,"sport_id": string,"starts_on"?: string | null,"status"?: Database["public"]['Enums']["competition_status"]
                  }
                  Update: {
                    "created_at"?: string,"default_venue_id"?: string | null,"ends_on"?: string | null,"entrant_type"?: Database["public"]['Enums']["entrant_type"],"format"?: Database["public"]['Enums']["competition_format"],"id"?: string,"league_id"?: string,"name"?: string,"organization_id"?: string,"registration_deadline"?: string | null,"registration_opens_at"?: string | null,"rules"?: NonNullable<Json>,"rules_text"?: string,"season_id"?: string | null,"sport_id"?: string,"starts_on"?: string | null,"status"?: Database["public"]['Enums']["competition_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "competitions_default_venue_id_fkey"
      columns: ["default_venue_id"]
isOneToOne: false
      referencedRelation: "venues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "competitions_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "competitions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "competitions_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "competitions_sport_id_fkey"
      columns: ["sport_id"]
isOneToOne: false
      referencedRelation: "sports"
      referencedColumns: ["id"]
    }
                  ]
                },"courts": {
                  Row: {
                    "available_dates": (string)[],"close_time": string,"created_at": string,"id": string,"league_id": string,"name": string,"open_time": string,"organization_id": string,"sport_ids": (string)[],"venue_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "available_dates"?: (string)[],"close_time"?: string,"created_at"?: string,"id"?: string,"league_id": string,"name": string,"open_time"?: string,"organization_id": string,"sport_ids"?: (string)[],"venue_id": string
                  }
                  Update: {
                    "available_dates"?: (string)[],"close_time"?: string,"created_at"?: string,"id"?: string,"league_id"?: string,"name"?: string,"open_time"?: string,"organization_id"?: string,"sport_ids"?: (string)[],"venue_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "courts_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "courts_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "courts_venue_id_fkey"
      columns: ["venue_id"]
isOneToOne: false
      referencedRelation: "venues"
      referencedColumns: ["id"]
    }
                  ]
                },"divisions": {
                  Row: {
                    "competition_id": string,"created_at": string,"criteria": NonNullable<Json>,"id": string,"league_id": string,"name": string,"organization_id": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "competition_id": string,"created_at"?: string,"criteria"?: NonNullable<Json>,"id"?: string,"league_id": string,"name": string,"organization_id": string,"sort_order"?: number
                  }
                  Update: {
                    "competition_id"?: string,"created_at"?: string,"criteria"?: NonNullable<Json>,"id"?: string,"league_id"?: string,"name"?: string,"organization_id"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "divisions_competition_id_fkey"
      columns: ["competition_id"]
isOneToOne: false
      referencedRelation: "competitions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "divisions_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "divisions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"document_signatures": {
                  Row: {
                    "consent_text": string,"consents": NonNullable<Json>,"content_hash": string,"id": string,"ip_address": unknown,"league_id": string,"organization_id": string,"player_id": string,"revoked_at": string | null,"signature_data": string,"signature_method": string,"signed_at": string,"signer_name": string,"signer_user_id": string,"template_id": string,"user_agent": string | null,"version_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "consent_text": string,"consents"?: NonNullable<Json>,"content_hash": string,"id"?: string,"ip_address"?: unknown,"league_id": string,"organization_id": string,"player_id": string,"revoked_at"?: string | null,"signature_data": string,"signature_method": string,"signed_at"?: string,"signer_name": string,"signer_user_id": string,"template_id": string,"user_agent"?: string | null,"version_id": string
                  }
                  Update: {
                    "consent_text"?: string,"consents"?: NonNullable<Json>,"content_hash"?: string,"id"?: string,"ip_address"?: unknown,"league_id"?: string,"organization_id"?: string,"player_id"?: string,"revoked_at"?: string | null,"signature_data"?: string,"signature_method"?: string,"signed_at"?: string,"signer_name"?: string,"signer_user_id"?: string,"template_id"?: string,"user_agent"?: string | null,"version_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_signatures_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_signatures_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_signatures_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_signatures_signer_user_id_fkey"
      columns: ["signer_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_signatures_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "document_templates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_signatures_version_id_fkey"
      columns: ["version_id"]
isOneToOne: false
      referencedRelation: "document_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"document_templates": {
                  Row: {
                    "active": boolean,"applies_to_competition_id": string | null,"created_at": string,"created_by": string | null,"current_version": number,"id": string,"kind": Database["public"]['Enums']["document_kind"],"league_id": string,"organization_id": string,"required": boolean,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"applies_to_competition_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"current_version"?: number,"id"?: string,"kind"?: Database["public"]['Enums']["document_kind"],"league_id": string,"organization_id": string,"required"?: boolean,"title": string
                  }
                  Update: {
                    "active"?: boolean,"applies_to_competition_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"current_version"?: number,"id"?: string,"kind"?: Database["public"]['Enums']["document_kind"],"league_id"?: string,"organization_id"?: string,"required"?: boolean,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_templates_applies_to_competition_id_fkey"
      columns: ["applies_to_competition_id"]
isOneToOne: false
      referencedRelation: "competitions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_templates_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_templates_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_templates_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"document_versions": {
                  Row: {
                    "body": string,"content_hash": string,"created_at": string,"created_by": string | null,"file_path": string | null,"id": string,"league_id": string,"organization_id": string,"template_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"content_hash": string,"created_at"?: string,"created_by"?: string | null,"file_path"?: string | null,"id"?: string,"league_id": string,"organization_id": string,"template_id": string,"version": number
                  }
                  Update: {
                    "body"?: string,"content_hash"?: string,"created_at"?: string,"created_by"?: string | null,"file_path"?: string | null,"id"?: string,"league_id"?: string,"organization_id"?: string,"template_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_versions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_versions_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_versions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_versions_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "document_templates"
      referencedColumns: ["id"]
    }
                  ]
                },"eligibility_rules": {
                  Row: {
                    "config": NonNullable<Json>,"created_at": string,"enabled": boolean,"id": string,"kind": string,"label": string,"league_id": string,"organization_id": string,"requires_proof": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "config"?: NonNullable<Json>,"created_at"?: string,"enabled"?: boolean,"id"?: string,"kind": string,"label": string,"league_id": string,"organization_id": string,"requires_proof"?: boolean
                  }
                  Update: {
                    "config"?: NonNullable<Json>,"created_at"?: string,"enabled"?: boolean,"id"?: string,"kind"?: string,"label"?: string,"league_id"?: string,"organization_id"?: string,"requires_proof"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "eligibility_rules_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "eligibility_rules_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"entrant_players": {
                  Row: {
                    "added_at": string,"competition_id": string,"entrant_id": string,"is_captain": boolean,"jersey_number": string | null,"league_id": string,"organization_id": string,"player_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_at"?: string,"competition_id": string,"entrant_id": string,"is_captain"?: boolean,"jersey_number"?: string | null,"league_id": string,"organization_id": string,"player_id": string
                  }
                  Update: {
                    "added_at"?: string,"competition_id"?: string,"entrant_id"?: string,"is_captain"?: boolean,"jersey_number"?: string | null,"league_id"?: string,"organization_id"?: string,"player_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "entrant_players_competition_id_fkey"
      columns: ["competition_id"]
isOneToOne: false
      referencedRelation: "competitions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "entrant_players_entrant_id_fkey"
      columns: ["entrant_id"]
isOneToOne: false
      referencedRelation: "entrants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "entrant_players_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "entrant_players_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "entrant_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    }
                  ]
                },"entrants": {
                  Row: {
                    "competition_id": string,"created_at": string,"created_by": string | null,"division_id": string | null,"group_label": string | null,"id": string,"league_id": string,"name": string,"organization_id": string,"seed": number | null,"status": Database["public"]['Enums']["entrant_status"],"team_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "competition_id": string,"created_at"?: string,"created_by"?: string | null,"division_id"?: string | null,"group_label"?: string | null,"id"?: string,"league_id": string,"name": string,"organization_id": string,"seed"?: number | null,"status"?: Database["public"]['Enums']["entrant_status"],"team_id"?: string | null
                  }
                  Update: {
                    "competition_id"?: string,"created_at"?: string,"created_by"?: string | null,"division_id"?: string | null,"group_label"?: string | null,"id"?: string,"league_id"?: string,"name"?: string,"organization_id"?: string,"seed"?: number | null,"status"?: Database["public"]['Enums']["entrant_status"],"team_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "entrants_competition_id_fkey"
      columns: ["competition_id"]
isOneToOne: false
      referencedRelation: "competitions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "entrants_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "entrants_division_id_fkey"
      columns: ["division_id"]
isOneToOne: false
      referencedRelation: "divisions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "entrants_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "entrants_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "entrants_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"invitations": {
                  Row: {
                    "accepted_at": string | null,"created_at": string,"email": string,"id": string,"invited_by": string | null,"league_id": string,"organization_id": string,"player_id": string | null,"role": Database["public"]['Enums']["league_role"],"team_id": string | null,"token": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"created_at"?: string,"email": string,"id"?: string,"invited_by"?: string | null,"league_id": string,"organization_id": string,"player_id"?: string | null,"role"?: Database["public"]['Enums']["league_role"],"team_id"?: string | null,"token"?: string
                  }
                  Update: {
                    "accepted_at"?: string | null,"created_at"?: string,"email"?: string,"id"?: string,"invited_by"?: string | null,"league_id"?: string,"organization_id"?: string,"player_id"?: string | null,"role"?: Database["public"]['Enums']["league_role"],"team_id"?: string | null,"token"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invitations_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invitations_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invitations_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invitations_player_fk"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invitations_team_fk"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"league_category_presets": {
                  Row: {
                    "defaults": NonNullable<Json>,"description": string,"key": string,"label": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "defaults"?: NonNullable<Json>,"description": string,"key": string,"label": string,"sort_order"?: number
                  }
                  Update: {
                    "defaults"?: NonNullable<Json>,"description"?: string,"key"?: string,"label"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"league_roles": {
                  Row: {
                    "created_at": string,"granted_by": string | null,"id": string,"league_id": string,"organization_id": string,"role": Database["public"]['Enums']["league_role"],"scope_sport_id": string | null,"scope_team_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"granted_by"?: string | null,"id"?: string,"league_id": string,"organization_id": string,"role": Database["public"]['Enums']["league_role"],"scope_sport_id"?: string | null,"scope_team_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"granted_by"?: string | null,"id"?: string,"league_id"?: string,"organization_id"?: string,"role"?: Database["public"]['Enums']["league_role"],"scope_sport_id"?: string | null,"scope_team_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "league_roles_granted_by_fkey"
      columns: ["granted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "league_roles_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "league_roles_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "league_roles_scope_sport_fk"
      columns: ["scope_sport_id"]
isOneToOne: false
      referencedRelation: "sports"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "league_roles_scope_team_fk"
      columns: ["scope_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "league_roles_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"leagues": {
                  Row: {
                    "business_model": Database["public"]['Enums']["business_model"],"category_key": string | null,"category_label": string,"cover_url": string | null,"created_at": string,"created_by": string | null,"description": string,"id": string,"location": string,"logo_url": string | null,"name": string,"organization_id": string,"organizer_name": string,"primary_color": string,"published_at": string | null,"secondary_color": string,"settings": NonNullable<Json>,"slug": string,"sponsorship_enabled": boolean,"status": Database["public"]['Enums']["league_status"],"timezone": string,"updated_at": string,"visibility": Database["public"]['Enums']["visibility"]
                  }
                  ComputedFields: never
                  Insert: {
                    "business_model"?: Database["public"]['Enums']["business_model"],"category_key"?: string | null,"category_label": string,"cover_url"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string,"id"?: string,"location"?: string,"logo_url"?: string | null,"name": string,"organization_id": string,"organizer_name"?: string,"primary_color"?: string,"published_at"?: string | null,"secondary_color"?: string,"settings"?: NonNullable<Json>,"slug": string,"sponsorship_enabled"?: boolean,"status"?: Database["public"]['Enums']["league_status"],"timezone"?: string,"updated_at"?: string,"visibility"?: Database["public"]['Enums']["visibility"]
                  }
                  Update: {
                    "business_model"?: Database["public"]['Enums']["business_model"],"category_key"?: string | null,"category_label"?: string,"cover_url"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string,"id"?: string,"location"?: string,"logo_url"?: string | null,"name"?: string,"organization_id"?: string,"organizer_name"?: string,"primary_color"?: string,"published_at"?: string | null,"secondary_color"?: string,"settings"?: NonNullable<Json>,"slug"?: string,"sponsorship_enabled"?: boolean,"status"?: Database["public"]['Enums']["league_status"],"timezone"?: string,"updated_at"?: string,"visibility"?: Database["public"]['Enums']["visibility"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "leagues_category_key_fkey"
      columns: ["category_key"]
isOneToOne: false
      referencedRelation: "league_category_presets"
      referencedColumns: ["key"]
    },{
      foreignKeyName: "leagues_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leagues_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"match_officials": {
                  Row: {
                    "league_id": string,"match_id": string,"official_id": string,"organization_id": string,"role": string
                  }
                  ComputedFields: never
                  Insert: {
                    "league_id": string,"match_id": string,"official_id": string,"organization_id": string,"role"?: string
                  }
                  Update: {
                    "league_id"?: string,"match_id"?: string,"official_id"?: string,"organization_id"?: string,"role"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "match_officials_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_officials_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_officials_official_id_fkey"
      columns: ["official_id"]
isOneToOne: false
      referencedRelation: "officials"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_officials_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"matches": {
                  Row: {
                    "bracket": string,"competition_id": string,"court_id": string | null,"created_at": string,"division_id": string | null,"duration_minutes": number,"entrant1_id": string | null,"entrant2_id": string | null,"finalized_at": string | null,"finalized_by": string | null,"forfeit_entrant_id": string | null,"group_label": string | null,"id": string,"if_necessary": boolean,"is_draw": boolean,"key": string,"label": string,"league_id": string,"live_state": NonNullable<Json>,"loser_to_match_id": string | null,"loser_to_slot": number | null,"match_number": number,"notes": string,"organization_id": string,"points1": number | null,"points2": number | null,"round": number,"scheduled_at": string | null,"score1": number | null,"score2": number | null,"scoring_lock_expires_at": string | null,"scoring_lock_user_id": string | null,"sponsor_id": string | null,"sport_id": string,"stage_id": string,"status": Database["public"]['Enums']["match_status"],"updated_at": string,"version": number,"winner_entrant_id": string | null,"winner_to_match_id": string | null,"winner_to_slot": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bracket": string,"competition_id": string,"court_id"?: string | null,"created_at"?: string,"division_id"?: string | null,"duration_minutes"?: number,"entrant1_id"?: string | null,"entrant2_id"?: string | null,"finalized_at"?: string | null,"finalized_by"?: string | null,"forfeit_entrant_id"?: string | null,"group_label"?: string | null,"id"?: string,"if_necessary"?: boolean,"is_draw"?: boolean,"key": string,"label"?: string,"league_id": string,"live_state"?: NonNullable<Json>,"loser_to_match_id"?: string | null,"loser_to_slot"?: number | null,"match_number": number,"notes"?: string,"organization_id": string,"points1"?: number | null,"points2"?: number | null,"round": number,"scheduled_at"?: string | null,"score1"?: number | null,"score2"?: number | null,"scoring_lock_expires_at"?: string | null,"scoring_lock_user_id"?: string | null,"sponsor_id"?: string | null,"sport_id": string,"stage_id": string,"status"?: Database["public"]['Enums']["match_status"],"updated_at"?: string,"version"?: number,"winner_entrant_id"?: string | null,"winner_to_match_id"?: string | null,"winner_to_slot"?: number | null
                  }
                  Update: {
                    "bracket"?: string,"competition_id"?: string,"court_id"?: string | null,"created_at"?: string,"division_id"?: string | null,"duration_minutes"?: number,"entrant1_id"?: string | null,"entrant2_id"?: string | null,"finalized_at"?: string | null,"finalized_by"?: string | null,"forfeit_entrant_id"?: string | null,"group_label"?: string | null,"id"?: string,"if_necessary"?: boolean,"is_draw"?: boolean,"key"?: string,"label"?: string,"league_id"?: string,"live_state"?: NonNullable<Json>,"loser_to_match_id"?: string | null,"loser_to_slot"?: number | null,"match_number"?: number,"notes"?: string,"organization_id"?: string,"points1"?: number | null,"points2"?: number | null,"round"?: number,"scheduled_at"?: string | null,"score1"?: number | null,"score2"?: number | null,"scoring_lock_expires_at"?: string | null,"scoring_lock_user_id"?: string | null,"sponsor_id"?: string | null,"sport_id"?: string,"stage_id"?: string,"status"?: Database["public"]['Enums']["match_status"],"updated_at"?: string,"version"?: number,"winner_entrant_id"?: string | null,"winner_to_match_id"?: string | null,"winner_to_slot"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "matches_competition_id_fkey"
      columns: ["competition_id"]
isOneToOne: false
      referencedRelation: "competitions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_court_id_fkey"
      columns: ["court_id"]
isOneToOne: false
      referencedRelation: "courts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_division_id_fkey"
      columns: ["division_id"]
isOneToOne: false
      referencedRelation: "divisions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_entrant1_id_fkey"
      columns: ["entrant1_id"]
isOneToOne: false
      referencedRelation: "entrants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_entrant2_id_fkey"
      columns: ["entrant2_id"]
isOneToOne: false
      referencedRelation: "entrants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_finalized_by_fkey"
      columns: ["finalized_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_forfeit_entrant_id_fkey"
      columns: ["forfeit_entrant_id"]
isOneToOne: false
      referencedRelation: "entrants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_loser_to_match_id_fkey"
      columns: ["loser_to_match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_scoring_lock_user_id_fkey"
      columns: ["scoring_lock_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_sponsor_fk"
      columns: ["sponsor_id"]
isOneToOne: false
      referencedRelation: "sponsors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_sport_id_fkey"
      columns: ["sport_id"]
isOneToOne: false
      referencedRelation: "sports"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_stage_id_fkey"
      columns: ["stage_id"]
isOneToOne: false
      referencedRelation: "stages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_winner_entrant_id_fkey"
      columns: ["winner_entrant_id"]
isOneToOne: false
      referencedRelation: "entrants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_winner_to_match_id_fkey"
      columns: ["winner_to_match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"kind": string,"league_id": string | null,"link": string | null,"organization_id": string | null,"read_at": string | null,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string,"created_at"?: string,"id"?: string,"kind": string,"league_id"?: string | null,"link"?: string | null,"organization_id"?: string | null,"read_at"?: string | null,"title": string,"user_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"kind"?: string,"league_id"?: string | null,"link"?: string | null,"organization_id"?: string | null,"read_at"?: string | null,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"officials": {
                  Row: {
                    "created_at": string,"id": string,"kind": string,"league_id": string,"name": string,"organization_id": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"league_id": string,"name": string,"organization_id": string,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"league_id"?: string,"name"?: string,"organization_id"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "officials_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "officials_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "officials_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"organization_members": {
                  Row: {
                    "created_at": string,"organization_id": string,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"organization_id": string,"role"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"organization_id"?: string,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "organization_members_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "organization_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"organizations": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"kind": string,"name": string,"slug": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"kind"?: string,"name": string,"slug": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"kind"?: string,"name"?: string,"slug"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "organizations_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"player_contacts": {
                  Row: {
                    "birth_date": string | null,"email": string | null,"employee_id": string | null,"league_id": string,"member_id": string | null,"organization_id": string,"phone": string | null,"player_id": string,"student_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "birth_date"?: string | null,"email"?: string | null,"employee_id"?: string | null,"league_id": string,"member_id"?: string | null,"organization_id": string,"phone"?: string | null,"player_id": string,"student_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "birth_date"?: string | null,"email"?: string | null,"employee_id"?: string | null,"league_id"?: string,"member_id"?: string | null,"organization_id"?: string,"phone"?: string | null,"player_id"?: string,"student_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "player_contacts_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_contacts_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_contacts_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "players"
      referencedColumns: ["id"]
    }
                  ]
                },"player_eligibility": {
                  Row: {
                    "created_at": string,"evidence": string,"evidence_path": string | null,"id": string,"league_id": string,"organization_id": string,"player_id": string,"review_note": string,"reviewed_at": string | null,"reviewed_by": string | null,"rule_id": string,"status": Database["public"]['Enums']["eligibility_status"],"submitted_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"evidence"?: string,"evidence_path"?: string | null,"id"?: string,"league_id": string,"organization_id": string,"player_id": string,"review_note"?: string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"rule_id": string,"status"?: Database["public"]['Enums']["eligibility_status"],"submitted_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"evidence"?: string,"evidence_path"?: string | null,"id"?: string,"league_id"?: string,"organization_id"?: string,"player_id"?: string,"review_note"?: string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"rule_id"?: string,"status"?: Database["public"]['Enums']["eligibility_status"],"submitted_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "player_eligibility_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_eligibility_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_eligibility_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_eligibility_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_eligibility_rule_id_fkey"
      columns: ["rule_id"]
isOneToOne: false
      referencedRelation: "eligibility_rules"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_eligibility_submitted_by_fkey"
      columns: ["submitted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"player_match_stats": {
                  Row: {
                    "competition_id": string,"entrant_id": string,"league_id": string,"match_id": string,"organization_id": string,"player_id": string,"sport_id": string,"stats": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "competition_id": string,"entrant_id": string,"league_id": string,"match_id": string,"organization_id": string,"player_id": string,"sport_id": string,"stats"?: NonNullable<Json>
                  }
                  Update: {
                    "competition_id"?: string,"entrant_id"?: string,"league_id"?: string,"match_id"?: string,"organization_id"?: string,"player_id"?: string,"sport_id"?: string,"stats"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "player_match_stats_competition_id_fkey"
      columns: ["competition_id"]
isOneToOne: false
      referencedRelation: "competitions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_match_stats_entrant_id_fkey"
      columns: ["entrant_id"]
isOneToOne: false
      referencedRelation: "entrants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_match_stats_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_match_stats_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_match_stats_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_match_stats_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_match_stats_sport_id_fkey"
      columns: ["sport_id"]
isOneToOne: false
      referencedRelation: "sports"
      referencedColumns: ["id"]
    }
                  ]
                },"players": {
                  Row: {
                    "bio": string,"created_at": string,"created_by": string | null,"display_name": string | null,"first_name": string,"gender": string | null,"graduation_batch": number | null,"id": string,"is_public": boolean,"jersey_number": string | null,"last_name": string,"league_id": string,"organization_id": string,"photo_url": string | null,"position": string | null,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bio"?: string,"created_at"?: string,"created_by"?: string | null,"display_name"?: never,"first_name": string,"gender"?: string | null,"graduation_batch"?: number | null,"id"?: string,"is_public"?: boolean,"jersey_number"?: string | null,"last_name": string,"league_id": string,"organization_id": string,"photo_url"?: string | null,"position"?: string | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "bio"?: string,"created_at"?: string,"created_by"?: string | null,"display_name"?: never,"first_name"?: string,"gender"?: string | null,"graduation_batch"?: number | null,"id"?: string,"is_public"?: boolean,"jersey_number"?: string | null,"last_name"?: string,"league_id"?: string,"organization_id"?: string,"photo_url"?: string | null,"position"?: string | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "players_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "players_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "players_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "players_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profile_private": {
                  Row: {
                    "birth_date": string | null,"email": string | null,"emergency_contact": string | null,"phone": string | null,"profile_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "birth_date"?: string | null,"email"?: string | null,"emergency_contact"?: string | null,"phone"?: string | null,"profile_id": string,"updated_at"?: string
                  }
                  Update: {
                    "birth_date"?: string | null,"email"?: string | null,"emergency_contact"?: string | null,"phone"?: string | null,"profile_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profile_private_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"created_at": string,"display_name": string | null,"full_name": string,"id": string,"is_super_admin": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"created_at"?: string,"display_name"?: string | null,"full_name"?: string,"id": string,"is_super_admin"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "avatar_url"?: string | null,"created_at"?: string,"display_name"?: string | null,"full_name"?: string,"id"?: string,"is_super_admin"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"scoring_events": {
                  Row: {
                    "clock_seconds": number | null,"created_at": string,"created_by": string | null,"id": string,"league_id": string,"match_id": string,"organization_id": string,"payload": NonNullable<Json>,"period": number | null,"player_id": string | null,"seq": number,"side": number | null,"type": string,"value": number | null,"void_reason": string | null,"voided": boolean,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "clock_seconds"?: number | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"league_id": string,"match_id": string,"organization_id": string,"payload"?: NonNullable<Json>,"period"?: number | null,"player_id"?: string | null,"seq": number,"side"?: number | null,"type": string,"value"?: number | null,"void_reason"?: string | null,"voided"?: boolean,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "clock_seconds"?: number | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"league_id"?: string,"match_id"?: string,"organization_id"?: string,"payload"?: NonNullable<Json>,"period"?: number | null,"player_id"?: string | null,"seq"?: number,"side"?: number | null,"type"?: string,"value"?: number | null,"void_reason"?: string | null,"voided"?: boolean,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "scoring_events_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "scoring_events_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "scoring_events_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "scoring_events_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "scoring_events_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "scoring_events_voided_by_fkey"
      columns: ["voided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"seasons": {
                  Row: {
                    "created_at": string,"ends_on": string | null,"id": string,"is_current": boolean,"league_id": string,"name": string,"organization_id": string,"starts_on": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"ends_on"?: string | null,"id"?: string,"is_current"?: boolean,"league_id": string,"name": string,"organization_id": string,"starts_on"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"ends_on"?: string | null,"id"?: string,"is_current"?: boolean,"league_id"?: string,"name"?: string,"organization_id"?: string,"starts_on"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "seasons_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "seasons_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"sponsor_placements": {
                  Row: {
                    "competition_id": string | null,"created_at": string,"id": string,"label": string | null,"league_id": string,"match_id": string | null,"organization_id": string,"placement": string,"sponsor_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "competition_id"?: string | null,"created_at"?: string,"id"?: string,"label"?: string | null,"league_id": string,"match_id"?: string | null,"organization_id": string,"placement": string,"sponsor_id": string
                  }
                  Update: {
                    "competition_id"?: string | null,"created_at"?: string,"id"?: string,"label"?: string | null,"league_id"?: string,"match_id"?: string | null,"organization_id"?: string,"placement"?: string,"sponsor_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sponsor_placements_competition_id_fkey"
      columns: ["competition_id"]
isOneToOne: false
      referencedRelation: "competitions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sponsor_placements_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sponsor_placements_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sponsor_placements_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sponsor_placements_sponsor_id_fkey"
      columns: ["sponsor_id"]
isOneToOne: false
      referencedRelation: "sponsors"
      referencedColumns: ["id"]
    }
                  ]
                },"sponsors": {
                  Row: {
                    "active": boolean,"created_at": string,"description": string,"id": string,"league_id": string,"logo_url": string | null,"name": string,"organization_id": string,"social_links": NonNullable<Json>,"sort_order": number,"tier": string,"website_url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"description"?: string,"id"?: string,"league_id": string,"logo_url"?: string | null,"name": string,"organization_id": string,"social_links"?: NonNullable<Json>,"sort_order"?: number,"tier"?: string,"website_url"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"description"?: string,"id"?: string,"league_id"?: string,"logo_url"?: string | null,"name"?: string,"organization_id"?: string,"social_links"?: NonNullable<Json>,"sort_order"?: number,"tier"?: string,"website_url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sponsors_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sponsors_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"sports": {
                  Row: {
                    "config": NonNullable<Json>,"created_at": string,"id": string,"league_id": string,"name": string,"organization_id": string,"sort_order": number,"sport_key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "config"?: NonNullable<Json>,"created_at"?: string,"id"?: string,"league_id": string,"name": string,"organization_id": string,"sort_order"?: number,"sport_key": string
                  }
                  Update: {
                    "config"?: NonNullable<Json>,"created_at"?: string,"id"?: string,"league_id"?: string,"name"?: string,"organization_id"?: string,"sort_order"?: number,"sport_key"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sports_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sports_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"stages": {
                  Row: {
                    "competition_id": string,"config": NonNullable<Json>,"created_at": string,"division_id": string | null,"id": string,"kind": Database["public"]['Enums']["stage_kind"],"league_id": string,"name": string,"organization_id": string,"sequence": number
                  }
                  ComputedFields: never
                  Insert: {
                    "competition_id": string,"config"?: NonNullable<Json>,"created_at"?: string,"division_id"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["stage_kind"],"league_id": string,"name": string,"organization_id": string,"sequence"?: number
                  }
                  Update: {
                    "competition_id"?: string,"config"?: NonNullable<Json>,"created_at"?: string,"division_id"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["stage_kind"],"league_id"?: string,"name"?: string,"organization_id"?: string,"sequence"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "stages_competition_id_fkey"
      columns: ["competition_id"]
isOneToOne: false
      referencedRelation: "competitions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stages_division_id_fkey"
      columns: ["division_id"]
isOneToOne: false
      referencedRelation: "divisions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stages_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stages_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"team_match_stats": {
                  Row: {
                    "entrant_id": string,"league_id": string,"match_id": string,"organization_id": string,"stats": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "entrant_id": string,"league_id": string,"match_id": string,"organization_id": string,"stats"?: NonNullable<Json>
                  }
                  Update: {
                    "entrant_id"?: string,"league_id"?: string,"match_id"?: string,"organization_id"?: string,"stats"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_match_stats_entrant_id_fkey"
      columns: ["entrant_id"]
isOneToOne: false
      referencedRelation: "entrants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_match_stats_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_match_stats_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_match_stats_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"teams": {
                  Row: {
                    "affiliation": string | null,"captain_user_id": string | null,"created_at": string,"created_by": string | null,"graduation_batch": number | null,"id": string,"league_id": string,"logo_url": string | null,"name": string,"organization_id": string,"primary_color": string | null,"short_name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "affiliation"?: string | null,"captain_user_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"graduation_batch"?: number | null,"id"?: string,"league_id": string,"logo_url"?: string | null,"name": string,"organization_id": string,"primary_color"?: string | null,"short_name"?: string | null
                  }
                  Update: {
                    "affiliation"?: string | null,"captain_user_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"graduation_batch"?: number | null,"id"?: string,"league_id"?: string,"logo_url"?: string | null,"name"?: string,"organization_id"?: string,"primary_color"?: string | null,"short_name"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "teams_captain_user_id_fkey"
      columns: ["captain_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "teams_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "teams_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "teams_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"venues": {
                  Row: {
                    "address": string,"created_at": string,"id": string,"league_id": string,"name": string,"notes": string,"organization_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string,"created_at"?: string,"id"?: string,"league_id": string,"name": string,"notes"?: string,"organization_id": string
                  }
                  Update: {
                    "address"?: string,"created_at"?: string,"id"?: string,"league_id"?: string,"name"?: string,"notes"?: string,"organization_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "venues_league_id_fkey"
      columns: ["league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "venues_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invitation":
{ Args: { "p_token": string }; Returns: string
                           },
"add_scoring_event":
{ Args: { "p_clock": number,"p_expected_version": number,"p_live_state": Json,"p_match": string,"p_payload": Json,"p_period": number,"p_player": string,"p_side": number,"p_status"?: string,"p_type": string,"p_value": number }; Returns: Json
                           },
"advance_match":
{ Args: { "p_match": string }; Returns: undefined
                           },
"assert_can_write_score":
{ Args: { "p_id": string,"p_reopening"?: boolean }; Returns: undefined
                           },
"assert_result_valid":
{ Args: { "p_id": string,"p_is_draw": boolean,"p_score1": number,"p_score2": number,"p_winner_side": number }; Returns: undefined
                           },
"can_finalize_match":
{ Args: { "p_match": string }; Returns: boolean
                           },
"can_manage_entrant":
{ Args: { "p_entrant": string }; Returns: boolean
                           },
"can_manage_team":
{ Args: { "p_team": string }; Returns: boolean
                           },
"can_score_match":
{ Args: { "p_match": string }; Returns: boolean
                           },
"can_view_league":
{ Args: { "p_league": string }; Returns: boolean
                           },
"claim_scoring_lock":
{ Args: { "p_force"?: boolean,"p_match": string }; Returns: Json
                           },
"correct_result":
{ Args: { "p_is_draw": boolean,"p_match": string,"p_player_stats"?: Json,"p_points1": number,"p_points2": number,"p_reason": string,"p_score1": number,"p_score2": number,"p_team_stats"?: Json,"p_winner_side": number }; Returns: Json
                           },
"create_league":
{ Args: { "p": Json }; Returns: string
                           },
"create_stage":
{ Args: { "p_competition": string,"p_config": Json,"p_division": string,"p_fixtures": Json,"p_kind": string,"p_name": string,"p_sequence": number }; Returns: string
                           },
"delete_stage":
{ Args: { "p_stage": string }; Returns: undefined
                           },
"finalize_match":
{ Args: { "p_expected_version": number,"p_is_draw": boolean,"p_match": string,"p_player_stats": Json,"p_points1": number,"p_points2": number,"p_score1": number,"p_score2": number,"p_team_stats": Json,"p_winner_side": number }; Returns: Json
                           },
"has_league_role":
{ Args: { "p_league": string,"p_roles": (Database["public"]['Enums']["league_role"])[],"p_sport"?: string }; Returns: boolean
                           },
"is_captain_of_player":
{ Args: { "p_player": string }; Returns: boolean
                           },
"is_league_admin":
{ Args: { "p_league": string }; Returns: boolean
                           },
"is_league_member":
{ Args: { "p_league": string }; Returns: boolean
                           },
"is_league_staff":
{ Args: { "p_league": string,"p_sport"?: string }; Returns: boolean
                           },
"is_org_admin":
{ Args: { "p_org": string }; Returns: boolean
                           },
"is_own_player":
{ Args: { "p_player": string }; Returns: boolean
                           },
"is_super_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_team_captain":
{ Args: { "p_team": string }; Returns: boolean
                           },
"league_flag":
{ Args: { "p_default"?: boolean,"p_flag": string,"p_league": string }; Returns: boolean
                           },
"my_player_clearance":
{ Args: { "p_player": string }; Returns: Json
                           },
"place_entrant":
{ Args: { "p_entrant": string,"p_match": string,"p_slot": number }; Returns: undefined
                           },
"player_clearance":
{ Args: { "p_competition"?: string,"p_player": string }; Returns: Json
                           },
"record_forfeit":
{ Args: { "p_forfeit_side": number,"p_match": string,"p_points1": number,"p_points2": number,"p_reason": string,"p_score1": number,"p_score2": number }; Returns: Json
                           },
"refresh_competition_status":
{ Args: { "p_comp": string }; Returns: undefined
                           },
"release_scoring_lock":
{ Args: { "p_match": string }; Returns: undefined
                           },
"reopen_match":
{ Args: { "p_match": string }; Returns: undefined
                           },
"retract_match":
{ Args: { "p_match": string }; Returns: undefined
                           },
"sign_document":
{ Args: { "p_consents": Json,"p_ip"?: string,"p_method": string,"p_player": string,"p_signature": string,"p_signer_name": string,"p_template": string,"p_user_agent"?: string }; Returns: string
                           },
"team_clearance":
{ Args: { "p_team": string }; Returns: {
              "clearance": Json,"player_id": string,"player_name": string
            }[]
                           },
"try_uuid":
{ Args: { "p": string }; Returns: string
                           },
"unplace_entrant":
{ Args: { "p_entrant": string,"p_match": string,"p_slot": number }; Returns: undefined
                           },
"upsert_document":
{ Args: { "p_body": string,"p_kind": string,"p_league": string,"p_required": boolean,"p_template": string,"p_title": string }; Returns: string
                           },
"void_scoring_event":
{ Args: { "p_event": string,"p_expected_version": number,"p_live_state": Json,"p_match": string,"p_reason": string,"p_status"?: string }; Returns: Json
                           },
"write_audit":
{ Args: { "p_action": string,"p_data": Json,"p_entity": string,"p_entity_id": string,"p_league": string,"p_org": string }; Returns: undefined
                           },
"write_match_stats":
{ Args: { "p_id": string,"p_player_stats": Json,"p_team_stats": Json }; Returns: undefined
                           }
          }
          Enums: {
            "announcement_scope": "league"|"sport"|"competition"|"division"|"team"|"captains","business_model": "free"|"cost_sharing"|"sponsored"|"commercial","competition_format": "round_robin"|"single_elimination"|"double_elimination"|"groups_playoffs"|"league_playoffs","competition_status": "draft"|"registration"|"scheduled"|"in_progress"|"completed","document_kind": "waiver"|"consent"|"code_of_conduct"|"participation"|"custom","eligibility_status": "pending"|"approved"|"rejected","entrant_status": "pending"|"approved"|"rejected"|"withdrawn","entrant_type": "team"|"singles"|"doubles"|"mixed_doubles","league_role": "league_admin"|"tournament_organizer"|"team_captain"|"scorekeeper"|"referee"|"player","league_status": "draft"|"published"|"archived","match_status": "scheduled"|"in_progress"|"completed"|"finalized"|"postponed"|"cancelled"|"forfeit"|"bye","stage_kind": "round_robin"|"group"|"single_elimination"|"double_elimination","visibility": "public"|"private"|"unlisted"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "announcement_scope": ["league", "sport", "competition", "division", "team", "captains"],"business_model": ["free", "cost_sharing", "sponsored", "commercial"],"competition_format": ["round_robin", "single_elimination", "double_elimination", "groups_playoffs", "league_playoffs"],"competition_status": ["draft", "registration", "scheduled", "in_progress", "completed"],"document_kind": ["waiver", "consent", "code_of_conduct", "participation", "custom"],"eligibility_status": ["pending", "approved", "rejected"],"entrant_status": ["pending", "approved", "rejected", "withdrawn"],"entrant_type": ["team", "singles", "doubles", "mixed_doubles"],"league_role": ["league_admin", "tournament_organizer", "team_captain", "scorekeeper", "referee", "player"],"league_status": ["draft", "published", "archived"],"match_status": ["scheduled", "in_progress", "completed", "finalized", "postponed", "cancelled", "forfeit", "bye"],"stage_kind": ["round_robin", "group", "single_elimination", "double_elimination"],"visibility": ["public", "private", "unlisted"]
          }
        }
} as const
