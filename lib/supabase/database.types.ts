
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "accounts": {
                  Row: {
                    "billing_note": string,"created_at": string,"deleted_at": string | null,"id": string,"kind": string,"name": string,"paid_until": string | null,"plan_id": string | null,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_note"?: string,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"kind"?: string,"name": string,"paid_until"?: string | null,"plan_id"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "billing_note"?: string,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"kind"?: string,"name"?: string,"paid_until"?: string | null,"plan_id"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "accounts_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "account_id": string | null,"action": string,"actor": string | null,"at": string,"entity": string,"entity_id": string | null,"id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id"?: string | null,"action": string,"actor"?: string | null,"at"?: string,"entity": string,"entity_id"?: string | null,"id"?: never
                  }
                  Update: {
                    "account_id"?: string | null,"action"?: string,"actor"?: string | null,"at"?: string,"entity"?: string,"entity_id"?: string | null,"id"?: never
                  }
                  Relationships: [
                    
                  ]
                },"categories": {
                  Row: {
                    "account_id": string,"created_at": string,"deleted_at": string | null,"id": string,"menu_id": string,"name": string,"sort_order": number,"translations": NonNullable<Json>,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"menu_id": string,"name": string,"sort_order"?: number,"translations"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Update: {
                    "account_id"?: string,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"menu_id"?: string,"name"?: string,"sort_order"?: number,"translations"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_menu_id_account_id_fkey"
      columns: ["menu_id","account_id"]
isOneToOne: false
      referencedRelation: "menus"
      referencedColumns: ["id","account_id"]
    }
                  ]
                },"discounts": {
                  Row: {
                    "account_id": string,"code": string | null,"created_at": string,"ends_on": string | null,"id": string,"is_active": boolean,"kind": string,"max_discount": number | null,"max_uses": number | null,"min_order": number,"name": string,"needs_phone": boolean,"once_per_phone": boolean,"starts_on": string | null,"updated_at": string,"value": number,"value_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"code"?: string | null,"created_at"?: string,"ends_on"?: string | null,"id"?: string,"is_active"?: boolean,"kind": string,"max_discount"?: number | null,"max_uses"?: number | null,"min_order"?: number,"name": string,"needs_phone"?: boolean,"once_per_phone"?: boolean,"starts_on"?: string | null,"updated_at"?: string,"value": number,"value_type": string
                  }
                  Update: {
                    "account_id"?: string,"code"?: string | null,"created_at"?: string,"ends_on"?: string | null,"id"?: string,"is_active"?: boolean,"kind"?: string,"max_discount"?: number | null,"max_uses"?: number | null,"min_order"?: number,"name"?: string,"needs_phone"?: boolean,"once_per_phone"?: boolean,"starts_on"?: string | null,"updated_at"?: string,"value"?: number,"value_type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "discounts_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    }
                  ]
                },"dishes": {
                  Row: {
                    "account_id": string,"category_id": string,"created_at": string,"deleted_at": string | null,"detail": string,"id": string,"image_alt": string,"image_path": string | null,"is_special": boolean,"name": string,"options": NonNullable<Json>,"price": number | null,"sort_order": number,"tags": (string)[],"translations": NonNullable<Json>,"updated_at": string,"veg": boolean | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"category_id": string,"created_at"?: string,"deleted_at"?: string | null,"detail"?: string,"id"?: string,"image_alt"?: string,"image_path"?: string | null,"is_special"?: boolean,"name": string,"options"?: NonNullable<Json>,"price"?: number | null,"sort_order"?: number,"tags"?: (string)[],"translations"?: NonNullable<Json>,"updated_at"?: string,"veg"?: boolean | null
                  }
                  Update: {
                    "account_id"?: string,"category_id"?: string,"created_at"?: string,"deleted_at"?: string | null,"detail"?: string,"id"?: string,"image_alt"?: string,"image_path"?: string | null,"is_special"?: boolean,"name"?: string,"options"?: NonNullable<Json>,"price"?: number | null,"sort_order"?: number,"tags"?: (string)[],"translations"?: NonNullable<Json>,"updated_at"?: string,"veg"?: boolean | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "dishes_category_id_account_id_fkey"
      columns: ["category_id","account_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id","account_id"]
    }
                  ]
                },"feedback": {
                  Row: {
                    "account_id": string,"client_hash": string,"comment": string,"created_at": string,"id": string,"is_hidden": boolean,"menu_id": string | null,"outlet_id": string,"qr_link_id": string | null,"rating": number
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"client_hash": string,"comment"?: string,"created_at"?: string,"id"?: string,"is_hidden"?: boolean,"menu_id"?: string | null,"outlet_id": string,"qr_link_id"?: string | null,"rating": number
                  }
                  Update: {
                    "account_id"?: string,"client_hash"?: string,"comment"?: string,"created_at"?: string,"id"?: string,"is_hidden"?: boolean,"menu_id"?: string | null,"outlet_id"?: string,"qr_link_id"?: string | null,"rating"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "feedback_menu_id_account_id_fkey"
      columns: ["menu_id","account_id"]
isOneToOne: false
      referencedRelation: "menus"
      referencedColumns: ["id","account_id"]
    },{
      foreignKeyName: "feedback_outlet_id_account_id_fkey"
      columns: ["outlet_id","account_id"]
isOneToOne: false
      referencedRelation: "outlets"
      referencedColumns: ["id","account_id"]
    },{
      foreignKeyName: "feedback_qr_link_id_account_id_fkey"
      columns: ["qr_link_id","account_id"]
isOneToOne: false
      referencedRelation: "qr_links"
      referencedColumns: ["id","account_id"]
    }
                  ]
                },"feedback_dishes": {
                  Row: {
                    "account_id": string,"dish_id": string,"feedback_id": string,"rating": number
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"dish_id": string,"feedback_id": string,"rating": number
                  }
                  Update: {
                    "account_id"?: string,"dish_id"?: string,"feedback_id"?: string,"rating"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "feedback_dishes_dish_id_account_id_fkey"
      columns: ["dish_id","account_id"]
isOneToOne: false
      referencedRelation: "dishes"
      referencedColumns: ["id","account_id"]
    },{
      foreignKeyName: "feedback_dishes_feedback_id_account_id_fkey"
      columns: ["feedback_id","account_id"]
isOneToOne: false
      referencedRelation: "feedback"
      referencedColumns: ["id","account_id"]
    }
                  ]
                },"guest_contacts": {
                  Row: {
                    "account_id": string,"consent_text": string,"consented_at": string,"created_at": string,"first_feedback_id": string | null,"first_order_id": string | null,"id": string,"name": string,"opt_out_token": string,"phone": string,"unsubscribed_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"consent_text": string,"consented_at"?: string,"created_at"?: string,"first_feedback_id"?: string | null,"first_order_id"?: string | null,"id"?: string,"name"?: string,"opt_out_token"?: string,"phone": string,"unsubscribed_at"?: string | null
                  }
                  Update: {
                    "account_id"?: string,"consent_text"?: string,"consented_at"?: string,"created_at"?: string,"first_feedback_id"?: string | null,"first_order_id"?: string | null,"id"?: string,"name"?: string,"opt_out_token"?: string,"phone"?: string,"unsubscribed_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "guest_contacts_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "guest_contacts_first_feedback_id_account_id_fkey"
      columns: ["first_feedback_id","account_id"]
isOneToOne: false
      referencedRelation: "feedback"
      referencedColumns: ["id","account_id"]
    },{
      foreignKeyName: "guest_contacts_first_order_id_account_id_fkey"
      columns: ["first_order_id","account_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id","account_id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "account_id": string,"created_at": string,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"created_at"?: string,"role"?: string,"user_id": string
                  }
                  Update: {
                    "account_id"?: string,"created_at"?: string,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    }
                  ]
                },"menu_versions": {
                  Row: {
                    "account_id": string,"id": string,"menu_id": string,"published_at": string,"published_by": string | null,"snapshot": NonNullable<Json>,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"id"?: string,"menu_id": string,"published_at"?: string,"published_by"?: string | null,"snapshot": NonNullable<Json>,"version": number
                  }
                  Update: {
                    "account_id"?: string,"id"?: string,"menu_id"?: string,"published_at"?: string,"published_by"?: string | null,"snapshot"?: NonNullable<Json>,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "menu_versions_menu_id_account_id_fkey"
      columns: ["menu_id","account_id"]
isOneToOne: false
      referencedRelation: "menus"
      referencedColumns: ["id","account_id"]
    }
                  ]
                },"menus": {
                  Row: {
                    "account_id": string,"created_at": string,"deleted_at": string | null,"ends_on": string | null,"id": string,"intro": string,"kind": string,"outlet_id": string,"published_version_id": string | null,"settings": NonNullable<Json>,"shown_from": string | null,"shown_until": string | null,"slug": string,"starts_on": string | null,"subtitle": string,"theme": string,"title": string,"translations": NonNullable<Json>,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"created_at"?: string,"deleted_at"?: string | null,"ends_on"?: string | null,"id"?: string,"intro"?: string,"kind"?: string,"outlet_id": string,"published_version_id"?: string | null,"settings"?: NonNullable<Json>,"shown_from"?: string | null,"shown_until"?: string | null,"slug": string,"starts_on"?: string | null,"subtitle"?: string,"theme"?: string,"title": string,"translations"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Update: {
                    "account_id"?: string,"created_at"?: string,"deleted_at"?: string | null,"ends_on"?: string | null,"id"?: string,"intro"?: string,"kind"?: string,"outlet_id"?: string,"published_version_id"?: string | null,"settings"?: NonNullable<Json>,"shown_from"?: string | null,"shown_until"?: string | null,"slug"?: string,"starts_on"?: string | null,"subtitle"?: string,"theme"?: string,"title"?: string,"translations"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "menus_outlet_id_account_id_fkey"
      columns: ["outlet_id","account_id"]
isOneToOne: false
      referencedRelation: "outlets"
      referencedColumns: ["id","account_id"]
    },{
      foreignKeyName: "menus_published_version_fk"
      columns: ["published_version_id","id"]
isOneToOne: false
      referencedRelation: "menu_versions"
      referencedColumns: ["id","menu_id"]
    }
                  ]
                },"message_log": {
                  Row: {
                    "account_id": string,"contact_id": string | null,"created_at": string,"error": string | null,"id": string,"kind": string,"provider_message_id": string | null,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"contact_id"?: string | null,"created_at"?: string,"error"?: string | null,"id"?: string,"kind": string,"provider_message_id"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "account_id"?: string,"contact_id"?: string | null,"created_at"?: string,"error"?: string | null,"id"?: string,"kind"?: string,"provider_message_id"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_log_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_log_contact_id_account_id_fkey"
      columns: ["contact_id","account_id"]
isOneToOne: false
      referencedRelation: "guest_contacts"
      referencedColumns: ["id","account_id"]
    }
                  ]
                },"order_items": {
                  Row: {
                    "account_id": string,"dish_id": string | null,"name": string,"option_label": string,"order_id": string,"position": number,"quantity": number,"unit_price": number
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"dish_id"?: string | null,"name": string,"option_label"?: string,"order_id": string,"position": number,"quantity": number,"unit_price": number
                  }
                  Update: {
                    "account_id"?: string,"dish_id"?: string | null,"name"?: string,"option_label"?: string,"order_id"?: string,"position"?: number,"quantity"?: number,"unit_price"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_items_dish_id_account_id_fkey"
      columns: ["dish_id","account_id"]
isOneToOne: false
      referencedRelation: "dishes"
      referencedColumns: ["id","account_id"]
    },{
      foreignKeyName: "order_items_order_id_account_id_fkey"
      columns: ["order_id","account_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id","account_id"]
    }
                  ]
                },"orders": {
                  Row: {
                    "account_id": string,"cancelled_by": string | null,"client_hash": string,"coupon_code": string,"created_at": string,"discount_amount": number,"discount_id": string | null,"discount_label": string,"discount_note": string,"discount_status": string,"guest_changed_at": string | null,"guest_changes": number,"guest_name": string,"guest_phone": string | null,"guest_phone_hash": string | null,"id": string,"menu_id": string | null,"note": string,"number": number,"outlet_id": string,"party_id": string,"phone_verified_at": string | null,"qr_link_id": string | null,"reference": string,"settled_at": string | null,"status": string,"status_token": string,"subtotal": number,"table_label": string,"table_moved_from": string,"total": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"cancelled_by"?: string | null,"client_hash": string,"coupon_code"?: string,"created_at"?: string,"discount_amount"?: number,"discount_id"?: string | null,"discount_label"?: string,"discount_note"?: string,"discount_status"?: string,"guest_changed_at"?: string | null,"guest_changes"?: number,"guest_name"?: string,"guest_phone"?: string | null,"guest_phone_hash"?: string | null,"id"?: string,"menu_id"?: string | null,"note"?: string,"number": number,"outlet_id": string,"party_id": string,"phone_verified_at"?: string | null,"qr_link_id"?: string | null,"reference"?: string,"settled_at"?: string | null,"status"?: string,"status_token"?: string,"subtotal": number,"table_label"?: string,"table_moved_from"?: string,"total": number,"updated_at"?: string
                  }
                  Update: {
                    "account_id"?: string,"cancelled_by"?: string | null,"client_hash"?: string,"coupon_code"?: string,"created_at"?: string,"discount_amount"?: number,"discount_id"?: string | null,"discount_label"?: string,"discount_note"?: string,"discount_status"?: string,"guest_changed_at"?: string | null,"guest_changes"?: number,"guest_name"?: string,"guest_phone"?: string | null,"guest_phone_hash"?: string | null,"id"?: string,"menu_id"?: string | null,"note"?: string,"number"?: number,"outlet_id"?: string,"party_id"?: string,"phone_verified_at"?: string | null,"qr_link_id"?: string | null,"reference"?: string,"settled_at"?: string | null,"status"?: string,"status_token"?: string,"subtotal"?: number,"table_label"?: string,"table_moved_from"?: string,"total"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_discount_id_account_id_fkey"
      columns: ["discount_id","account_id"]
isOneToOne: false
      referencedRelation: "discounts"
      referencedColumns: ["id","account_id"]
    },{
      foreignKeyName: "orders_menu_id_account_id_fkey"
      columns: ["menu_id","account_id"]
isOneToOne: false
      referencedRelation: "menus"
      referencedColumns: ["id","account_id"]
    },{
      foreignKeyName: "orders_outlet_id_account_id_fkey"
      columns: ["outlet_id","account_id"]
isOneToOne: false
      referencedRelation: "outlets"
      referencedColumns: ["id","account_id"]
    },{
      foreignKeyName: "orders_party_id_account_id_fkey"
      columns: ["party_id","account_id"]
isOneToOne: false
      referencedRelation: "table_parties"
      referencedColumns: ["id","account_id"]
    },{
      foreignKeyName: "orders_qr_link_id_account_id_fkey"
      columns: ["qr_link_id","account_id"]
isOneToOne: false
      referencedRelation: "qr_links"
      referencedColumns: ["id","account_id"]
    }
                  ]
                },"outlets": {
                  Row: {
                    "account_id": string,"created_at": string,"currency": string,"deleted_at": string | null,"google_review_url": string | null,"id": string,"is_demo": boolean,"logo_path": string | null,"name": string,"ordering_paused": boolean,"price_note": string,"slug": string,"tagline": string,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"created_at"?: string,"currency"?: string,"deleted_at"?: string | null,"google_review_url"?: string | null,"id"?: string,"is_demo"?: boolean,"logo_path"?: string | null,"name": string,"ordering_paused"?: boolean,"price_note"?: string,"slug": string,"tagline"?: string,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "account_id"?: string,"created_at"?: string,"currency"?: string,"deleted_at"?: string | null,"google_review_url"?: string | null,"id"?: string,"is_demo"?: boolean,"logo_path"?: string | null,"name"?: string,"ordering_paused"?: boolean,"price_note"?: string,"slug"?: string,"tagline"?: string,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "outlets_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    }
                  ]
                },"phone_codes": {
                  Row: {
                    "account_id": string,"attempts": number,"code_hash": string,"created_at": string,"id": string,"outlet_id": string,"phone_hash": string,"token": string | null,"used_at": string | null,"verified_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"attempts"?: number,"code_hash": string,"created_at"?: string,"id"?: string,"outlet_id": string,"phone_hash": string,"token"?: string | null,"used_at"?: string | null,"verified_at"?: string | null
                  }
                  Update: {
                    "account_id"?: string,"attempts"?: number,"code_hash"?: string,"created_at"?: string,"id"?: string,"outlet_id"?: string,"phone_hash"?: string,"token"?: string | null,"used_at"?: string | null,"verified_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "phone_codes_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "phone_codes_outlet_id_fkey"
      columns: ["outlet_id"]
isOneToOne: false
      referencedRelation: "outlets"
      referencedColumns: ["id"]
    }
                  ]
                },"plans": {
                  Row: {
                    "allows_discounts": boolean,"allows_feedback": boolean,"allows_guest_list": boolean,"allows_monthly_report": boolean,"allows_ordering": boolean,"annual_months_charged": number,"code": string,"created_at": string,"currency": string,"description": string,"excluded": NonNullable<Json>,"features": NonNullable<Json>,"id": string,"is_active": boolean,"is_featured": boolean,"is_placeholder": boolean,"max_outlets": number | null,"monthly_price": number,"name": string,"setup_fee": number,"sort_order": number,"team_changes_per_month": number,"updated_at": string,"whatsapp_broadcasts_per_month": number,"whatsapp_messages_per_month": number
                  }
                  ComputedFields: never
                  Insert: {
                    "allows_discounts"?: boolean,"allows_feedback"?: boolean,"allows_guest_list"?: boolean,"allows_monthly_report"?: boolean,"allows_ordering"?: boolean,"annual_months_charged"?: number,"code": string,"created_at"?: string,"currency"?: string,"description"?: string,"excluded"?: NonNullable<Json>,"features"?: NonNullable<Json>,"id"?: string,"is_active"?: boolean,"is_featured"?: boolean,"is_placeholder"?: boolean,"max_outlets"?: number | null,"monthly_price": number,"name": string,"setup_fee"?: number,"sort_order"?: number,"team_changes_per_month"?: number,"updated_at"?: string,"whatsapp_broadcasts_per_month"?: number,"whatsapp_messages_per_month"?: number
                  }
                  Update: {
                    "allows_discounts"?: boolean,"allows_feedback"?: boolean,"allows_guest_list"?: boolean,"allows_monthly_report"?: boolean,"allows_ordering"?: boolean,"annual_months_charged"?: number,"code"?: string,"created_at"?: string,"currency"?: string,"description"?: string,"excluded"?: NonNullable<Json>,"features"?: NonNullable<Json>,"id"?: string,"is_active"?: boolean,"is_featured"?: boolean,"is_placeholder"?: boolean,"max_outlets"?: number | null,"monthly_price"?: number,"name"?: string,"setup_fee"?: number,"sort_order"?: number,"team_changes_per_month"?: number,"updated_at"?: string,"whatsapp_broadcasts_per_month"?: number,"whatsapp_messages_per_month"?: number
                  }
                  Relationships: [
                    
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"device": string,"endpoint": string,"last_seen_at": string,"p256dh": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"device"?: string,"endpoint": string,"last_seen_at"?: string,"p256dh": string,"user_id": string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"device"?: string,"endpoint"?: string,"last_seen_at"?: string,"p256dh"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"qr_links": {
                  Row: {
                    "account_id": string,"code": string,"created_at": string,"id": string,"is_active": boolean,"is_table": boolean,"joined_to": string | null,"label": string,"menu_id": string | null,"outlet_id": string,"seats": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"code": string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_table"?: boolean,"joined_to"?: string | null,"label"?: string,"menu_id"?: string | null,"outlet_id": string,"seats"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "account_id"?: string,"code"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_table"?: boolean,"joined_to"?: string | null,"label"?: string,"menu_id"?: string | null,"outlet_id"?: string,"seats"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "qr_links_joined_to_fkey"
      columns: ["joined_to"]
isOneToOne: false
      referencedRelation: "qr_links"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "qr_links_menu_id_account_id_fkey"
      columns: ["menu_id","account_id"]
isOneToOne: false
      referencedRelation: "menus"
      referencedColumns: ["id","account_id"]
    },{
      foreignKeyName: "qr_links_outlet_id_account_id_fkey"
      columns: ["outlet_id","account_id"]
isOneToOne: false
      referencedRelation: "outlets"
      referencedColumns: ["id","account_id"]
    }
                  ]
                },"scan_daily": {
                  Row: {
                    "account_id": string,"day": string,"qr_link_id": string,"scans": number
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"day": string,"qr_link_id": string,"scans"?: number
                  }
                  Update: {
                    "account_id"?: string,"day"?: string,"qr_link_id"?: string,"scans"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "scan_daily_qr_link_id_account_id_fkey"
      columns: ["qr_link_id","account_id"]
isOneToOne: false
      referencedRelation: "qr_links"
      referencedColumns: ["id","account_id"]
    }
                  ]
                },"sold_out": {
                  Row: {
                    "account_id": string,"dish_id": string,"marked_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"dish_id": string,"marked_at"?: string
                  }
                  Update: {
                    "account_id"?: string,"dish_id"?: string,"marked_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sold_out_dish_id_account_id_fkey"
      columns: ["dish_id","account_id"]
isOneToOne: false
      referencedRelation: "dishes"
      referencedColumns: ["id","account_id"]
    }
                  ]
                },"staff": {
                  Row: {
                    "created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"table_parties": {
                  Row: {
                    "account_id": string,"closed_at": string | null,"created_at": string,"guest_count": number | null,"id": string,"outlet_id": string,"token": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"closed_at"?: string | null,"created_at"?: string,"guest_count"?: number | null,"id"?: string,"outlet_id": string,"token"?: string
                  }
                  Update: {
                    "account_id"?: string,"closed_at"?: string | null,"created_at"?: string,"guest_count"?: number | null,"id"?: string,"outlet_id"?: string,"token"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "table_parties_outlet_id_account_id_fkey"
      columns: ["outlet_id","account_id"]
isOneToOne: false
      referencedRelation: "outlets"
      referencedColumns: ["id","account_id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "check_coupon":
{ Args: { "p_code": string,"p_outlet_slug": string }; Returns: Json
                           },
"confirm_order_phone":
{ Args: { "p_order": string,"p_token": string }; Returns: boolean
                           },
"copy_menu":
{ Args: { "p_menu": string,"p_outlet": string,"p_slug": string,"p_title": string }; Returns: string
                           },
"discount_results":
{ Args: { "p_account": string }; Returns: {
              "discount_given": number,"discount_id": string,"sales": number,"uses": number
            }[]
                           },
"drop_phone_code":
{ Args: { "p_id": string }; Returns: undefined
                           },
"guest_addresses":
{ Args: Record<PropertyKey, never>; Returns: {
              "menu": string,"outlet": string
            }[]
                           },
"guest_cancel_order":
{ Args: { "p_token": string }; Returns: Json
                           },
"guest_change_order":
{ Args: { "p_guest_name": string,"p_items": Json,"p_note": string,"p_token": string }; Returns: Json
                           },
"guest_insights":
{ Args: { "p_account": string }; Returns: {
              "contact_id": string,"favourite": string,"first_order_at": string,"last_order_at": string,"orders": number,"spent": number
            }[]
                           },
"guest_menu":
{ Args: { "p_menu_slug": string,"p_outlet_slug": string }; Returns: Json
                           },
"guest_menus":
{ Args: { "p_outlet_slug": string }; Returns: {
              "ends_on": string,"kind": string,"shown_from": string,"shown_until": string,"slug": string,"starts_on": string,"subtitle": string,"theme": string,"title": string
            }[]
                           },
"join_tables":
{ Args: { "p_account": string,"p_lead": string,"p_tables": (string)[] }; Returns: number
                           },
"menu_dish_ratings":
{ Args: { "p_menu": string }; Returns: {
              "average": number,"dish_id": string,"ratings": number
            }[]
                           },
"monthly_dish_report":
{ Args: { "p_account": string,"p_month": string }; Returns: {
              "average": number,"dish_id": string,"dish_name": string,"ratings": number
            }[]
                           },
"opt_out":
{ Args: { "p_token": string }; Returns: boolean
                           },
"order_offers":
{ Args: { "p_outlet_slug": string }; Returns: Json
                           },
"order_status":
{ Args: { "p_token": string }; Returns: Json
                           },
"outlet_features":
{ Args: { "p_slug": string }; Returns: {
              "feedback": boolean,"guest_list": boolean,"online": boolean,"ordering": boolean,"ordering_paused": boolean
            }[]
                           },
"party_invite":
{ Args: { "p_outlet_slug": string,"p_token": string }; Returns: Json
                           },
"place_order":
{ Args: { "p_client_hash": string,"p_coupon"?: string,"p_guest_count"?: number,"p_guest_name": string,"p_items": Json,"p_menu_slug": string,"p_note": string,"p_offers_consent"?: string,"p_outlet_slug": string,"p_party"?: string,"p_phone"?: string,"p_qr_code": string }; Returns: Json
                           },
"publish_menu":
{ Args: { "p_menu": string }; Returns: string
                           },
"qr_scan_totals":
{ Args: { "p_account": string }; Returns: {
              "last_30_days": number,"qr_link_id": string,"total": number
            }[]
                           },
"record_scan":
{ Args: { "p_code": string }; Returns: {
              "menu_slug": string,"outlet_slug": string
            }[]
                           },
"request_phone_code":
{ Args: { "p_code": string,"p_outlet_slug": string,"p_phone": string }; Returns: string
                           },
"separate_tables":
{ Args: { "p_account": string,"p_table": string }; Returns: number
                           },
"settle_table":
{ Args: { "p_account": string,"p_orders"?: (string)[],"p_qr_link": string }; Returns: Json
                           },
"submit_feedback":
{ Args: { "p_client_hash": string,"p_comment": string,"p_consent_text": string,"p_contact_name": string,"p_contact_phone": string,"p_dish_ratings": Json,"p_menu_slug": string,"p_outlet_slug": string,"p_qr_code": string,"p_rating": number }; Returns: Json
                           },
"table_report":
{ Args: { "p_account": string,"p_days": number }; Returns: {
              "average": number,"bills": number,"guests": number,"label": string,"last_order_at": string,"orders": number,"outlet_id": string,"per_guest": number,"qr_link_id": string,"sales": number
            }[]
                           },
"user_id_by_email":
{ Args: { "p_email": string }; Returns: string
                           },
"verify_phone_code":
{ Args: { "p_code": string,"p_outlet_slug": string,"p_phone": string }; Returns: string
                           }
          }
          Enums: {
            [_ in never]: never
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
  "public": {
          Enums: {
            
          }
        }
} as const
