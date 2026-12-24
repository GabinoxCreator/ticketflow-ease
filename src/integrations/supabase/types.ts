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
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      aberturas_evento: {
        Row: {
          cliente: string
          created_at: string
          criada_por: string | null
          enviada_em: string | null
          etapa_atual: number
          event_id: string | null
          id: string
          nota_interna: string | null
          pendencias: NonNullable<Json>
          producer_profile_id: string | null
          rascunho_criado_em: string | null
          respostas: NonNullable<Json>
          taxa_percent: number
          token: string
          ultima_edicao_em: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cliente: string
          created_at?: string
          criada_por?: string | null
          enviada_em?: string | null
          etapa_atual?: number
          event_id?: string | null
          id?: string
          nota_interna?: string | null
          pendencias?: NonNullable<Json>
          producer_profile_id?: string | null
          rascunho_criado_em?: string | null
          respostas?: NonNullable<Json>
          taxa_percent?: number
          token?: string
          ultima_edicao_em?: string | null
          updated_at?: string
        }
        Update: {
          cliente?: string
          created_at?: string
          criada_por?: string | null
          enviada_em?: string | null
          etapa_atual?: number
          event_id?: string | null
          id?: string
          nota_interna?: string | null
          pendencias?: NonNullable<Json>
          producer_profile_id?: string | null
          rascunho_criado_em?: string | null
          respostas?: NonNullable<Json>
          taxa_percent?: number
          token?: string
          ultima_edicao_em?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "aberturas_evento_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aberturas_evento_producer_profile_id_fkey"
            columns: ["producer_profile_id"]
            isOneToOne: false
            referencedRelation: "producer_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      aceites_legais: {
        Row: {
          aceito_em: string
          contexto: string
          documento: string
          id: string
          ip: unknown
          navegador: string | null
          pedido_id: string | null
          usuario_id: string
          versao: string
        }
        ComputedFields: never
        Insert: {
          aceito_em?: string
          contexto: string
          documento: string
          id?: string
          ip?: unknown
          navegador?: string | null
          pedido_id?: string | null
          usuario_id: string
          versao: string
        }
        Update: {
          aceito_em?: string
          contexto?: string
          documento?: string
          id?: string
          ip?: unknown
          navegador?: string | null
          pedido_id?: string | null
          usuario_id?: string
          versao?: string
        }
        Relationships: [
          {
            foreignKeyName: "aceites_legais_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_section_permissions: {
        Row: {
          created_at: string
          id: string
          section: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          section: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          section?: string
          user_id?: string
        }
        Relationships: []
      }
      alunos_lista: {
        Row: {
          anonimizado_em: string | null
          celular_responsavel: string | null
          cpf: string | null
          criado_em: string
          id: string
          lista_id: string
          nascimento: string | null
          nome: string | null
          sessoes: number[]
        }
        ComputedFields: never
        Insert: {
          anonimizado_em?: string | null
          celular_responsavel?: string | null
          cpf?: string | null
          criado_em?: string
          id?: string
          lista_id: string
          nascimento?: string | null
          nome?: string | null
          sessoes: number[]
        }
        Update: {
          anonimizado_em?: string | null
          celular_responsavel?: string | null
          cpf?: string | null
          criado_em?: string
          id?: string
          lista_id?: string
          nascimento?: string | null
          nome?: string | null
          sessoes?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "alunos_lista_lista_id_fkey"
            columns: ["lista_id"]
            isOneToOne: false
            referencedRelation: "listas_alunos"
            referencedColumns: ["id"]
          },
        ]
      }
      alunos_passes: {
        Row: {
          aluno_id: string
          criado_em: string
          passe: string
          user_id: string
          vale_ate: string
        }
        ComputedFields: never
        Insert: {
          aluno_id: string
          criado_em?: string
          passe?: string
          user_id: string
          vale_ate: string
        }
        Update: {
          aluno_id?: string
          criado_em?: string
          passe?: string
          user_id?: string
          vale_ate?: string
        }
        Relationships: [
          {
            foreignKeyName: "alunos_passes_aluno_id_fkey"
            columns: ["aluno_id"]
            isOneToOne: false
            referencedRelation: "alunos_lista"
            referencedColumns: ["id"]
          },
        ]
      }
      alunos_pedidos: {
        Row: {
          aluno_id: string
          criado_em: string
          lista_id: string
          order_id: string
        }
        ComputedFields: never
        Insert: {
          aluno_id: string
          criado_em?: string
          lista_id: string
          order_id: string
        }
        Update: {
          aluno_id?: string
          criado_em?: string
          lista_id?: string
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alunos_pedidos_aluno_id_fkey"
            columns: ["aluno_id"]
            isOneToOne: false
            referencedRelation: "alunos_lista"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alunos_pedidos_lista_id_fkey"
            columns: ["lista_id"]
            isOneToOne: false
            referencedRelation: "listas_alunos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alunos_pedidos_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      alunos_reservas: {
        Row: {
          aluno_id: string
          criado_em: string
          event_id: string
          hold_token: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          aluno_id: string
          criado_em?: string
          event_id: string
          hold_token: string
          user_id: string
        }
        Update: {
          aluno_id?: string
          criado_em?: string
          event_id?: string
          hold_token?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alunos_reservas_aluno_id_fkey"
            columns: ["aluno_id"]
            isOneToOne: false
            referencedRelation: "alunos_lista"
            referencedColumns: ["id"]
          },
        ]
      }
      aporte_descontos: {
        Row: {
          aporte_id: string
          dia: string
          dias: number
          em: string
          event_id: string
          id: string
          juros: number
          juros_do_periodo: number
          motivo: string
          payout_id: string | null
          principal: number
          valor: number
        }
        ComputedFields: never
        Insert: {
          aporte_id: string
          dia: string
          dias: number
          em?: string
          event_id: string
          id?: string
          juros: number
          juros_do_periodo: number
          motivo: string
          payout_id?: string | null
          principal: number
          valor: number
        }
        Update: {
          aporte_id?: string
          dia?: string
          dias?: number
          em?: string
          event_id?: string
          id?: string
          juros?: number
          juros_do_periodo?: number
          motivo?: string
          payout_id?: string | null
          principal?: number
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "aporte_descontos_aporte_id_fkey"
            columns: ["aporte_id"]
            isOneToOne: false
            referencedRelation: "aportes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aporte_descontos_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aporte_descontos_payout_id_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "payouts"
            referencedColumns: ["id"]
          },
        ]
      }
      aportes: {
        Row: {
          cancelado_em: string | null
          cancelado_motivo: string | null
          cancelado_por: string | null
          concedido_em: string
          event_id: string | null
          id: string
          nota: string | null
          producer_profile_id: string
          registrado_em: string
          registrado_por: string
          taxa_mensal: number
          valor: number
        }
        ComputedFields: never
        Insert: {
          cancelado_em?: string | null
          cancelado_motivo?: string | null
          cancelado_por?: string | null
          concedido_em: string
          event_id?: string | null
          id?: string
          nota?: string | null
          producer_profile_id: string
          registrado_em?: string
          registrado_por: string
          taxa_mensal: number
          valor: number
        }
        Update: {
          cancelado_em?: string | null
          cancelado_motivo?: string | null
          cancelado_por?: string | null
          concedido_em?: string
          event_id?: string | null
          id?: string
          nota?: string | null
          producer_profile_id?: string
          registrado_em?: string
          registrado_por?: string
          taxa_mensal?: number
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "aportes_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aportes_producer_profile_id_fkey"
            columns: ["producer_profile_id"]
            isOneToOne: false
            referencedRelation: "producer_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          id: string
          metadata: Json | null
          target_id: string | null
          target_type: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          id?: string
          metadata?: Json | null
          target_id?: string | null
          target_type: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          id?: string
          metadata?: Json | null
          target_id?: string | null
          target_type?: string
        }
        Relationships: []
      }
      auth_codigos: {
        Row: {
          canal: string
          codigo_hash: string
          cpf: string | null
          criado_em: string
          destino: string
          expira_em: string
          id: string
          ip: string | null
          nome: string | null
          proposito: string
          provado_em: string | null
          tentativas: number
          usado_em: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          canal: string
          codigo_hash: string
          cpf?: string | null
          criado_em?: string
          destino: string
          expira_em: string
          id?: string
          ip?: string | null
          nome?: string | null
          proposito: string
          provado_em?: string | null
          tentativas?: number
          usado_em?: string | null
          user_id?: string | null
        }
        Update: {
          canal?: string
          codigo_hash?: string
          cpf?: string | null
          criado_em?: string
          destino?: string
          expira_em?: string
          id?: string
          ip?: string | null
          nome?: string | null
          proposito?: string
          provado_em?: string | null
          tentativas?: number
          usado_em?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      auth_rate_limits: {
        Row: {
          attempts: number
          blocked_until: string | null
          bucket_key: string
          last_attempt_at: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          blocked_until?: string | null
          bucket_key: string
          last_attempt_at?: string
          window_start?: string
        }
        Update: {
          attempts?: number
          blocked_until?: string | null
          bucket_key?: string
          last_attempt_at?: string
          window_start?: string
        }
        Relationships: []
      }
      checkin_logs: {
        Row: {
          action: string
          collaborator_id: string | null
          created_at: string
          event_id: string
          guest_entry_id: string | null
          id: string
          operator_id: string | null
          source: string
          ticket_id: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string
          collaborator_id?: string | null
          created_at?: string
          event_id: string
          guest_entry_id?: string | null
          id?: string
          operator_id?: string | null
          source?: string
          ticket_id?: string | null
        }
        Update: {
          action?: string
          collaborator_id?: string | null
          created_at?: string
          event_id?: string
          guest_entry_id?: string | null
          id?: string
          operator_id?: string | null
          source?: string
          ticket_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "checkin_logs_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkin_logs_guest_entry_id_fkey"
            columns: ["guest_entry_id"]
            isOneToOne: false
            referencedRelation: "guest_list_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkin_logs_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      collaborator_credentials: {
        Row: {
          collaborator_id: string
          created_at: string | null
          id: string
          password_hash: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          collaborator_id: string
          created_at?: string | null
          id?: string
          password_hash: string
          updated_at?: string | null
        }
        Update: {
          collaborator_id?: string
          created_at?: string | null
          id?: string
          password_hash?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "collaborator_credentials_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: true
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      collaborator_events: {
        Row: {
          collaborator_id: string
          created_at: string
          event_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          collaborator_id: string
          created_at?: string
          event_id: string
          id?: string
        }
        Update: {
          collaborator_id?: string
          created_at?: string
          event_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "collaborator_events_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaborator_events_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      collaborator_sessions: {
        Row: {
          collaborator_id: string
          created_at: string
          expires_at: string
          id: string
          session_token_hash: string
        }
        ComputedFields: never
        Insert: {
          collaborator_id: string
          created_at?: string
          expires_at: string
          id?: string
          session_token_hash: string
        }
        Update: {
          collaborator_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          session_token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "collaborator_sessions_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: true
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      collaborators: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          producer_id: string
          updated_at: string
          username: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          producer_id: string
          updated_at?: string
          username: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          producer_id?: string
          updated_at?: string
          username?: string
        }
        Relationships: []
      }
      conferencias_de_documento: {
        Row: {
          criada_em: string
          documento_hash: string
          id: string
          usada_em: string | null
          usada_por: string | null
        }
        ComputedFields: never
        Insert: {
          criada_em?: string
          documento_hash: string
          id?: string
          usada_em?: string | null
          usada_por?: string | null
        }
        Update: {
          criada_em?: string
          documento_hash?: string
          id?: string
          usada_em?: string | null
          usada_por?: string | null
        }
        Relationships: []
      }
      convite_campanhas: {
        Row: {
          arte_url: string | null
          ativa: boolean
          atualizado_em: string
          cor_apoio: string
          cor_fundo: string
          cor_primaria: string
          criado_em: string
          dono_user_id: string | null
          id: string
          local: string | null
          logo_url: string | null
          nome: string
          patrocinador: string | null
          remetente_nome: string
          responder_para: string | null
          textos: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          arte_url?: string | null
          ativa?: boolean
          atualizado_em?: string
          cor_apoio?: string
          cor_fundo?: string
          cor_primaria?: string
          criado_em?: string
          dono_user_id?: string | null
          id?: string
          local?: string | null
          logo_url?: string | null
          nome: string
          patrocinador?: string | null
          remetente_nome: string
          responder_para?: string | null
          textos?: NonNullable<Json>
        }
        Update: {
          arte_url?: string | null
          ativa?: boolean
          atualizado_em?: string
          cor_apoio?: string
          cor_fundo?: string
          cor_primaria?: string
          criado_em?: string
          dono_user_id?: string | null
          id?: string
          local?: string | null
          logo_url?: string | null
          nome?: string
          patrocinador?: string | null
          remetente_nome?: string
          responder_para?: string | null
          textos?: NonNullable<Json>
        }
        Relationships: []
      }
      convite_convidados: {
        Row: {
          acompanhante_n: number
          atualizado_em: string
          cancelado_em: string | null
          celular: string | null
          codigo_entrada: string
          confirmado_em: string | null
          convite_envio_em: string | null
          criado_em: string
          dias: string[] | null
          email: string | null
          id: string
          indicado_por: string | null
          lembrete_whatsapp: boolean
          lembrete_whatsapp_em: string | null
          lista_id: string
          nome: string
          primeiro_toque_em: string | null
          recusado_em: string | null
          situacao: string
          token: string
          toques: number
          ultimo_toque_em: string | null
        }
        ComputedFields: never
        Insert: {
          acompanhante_n?: number
          atualizado_em?: string
          cancelado_em?: string | null
          celular?: string | null
          codigo_entrada?: string
          confirmado_em?: string | null
          convite_envio_em?: string | null
          criado_em?: string
          dias?: string[] | null
          email?: string | null
          id?: string
          indicado_por?: string | null
          lembrete_whatsapp?: boolean
          lembrete_whatsapp_em?: string | null
          lista_id: string
          nome: string
          primeiro_toque_em?: string | null
          recusado_em?: string | null
          situacao?: string
          token?: string
          toques?: number
          ultimo_toque_em?: string | null
        }
        Update: {
          acompanhante_n?: number
          atualizado_em?: string
          cancelado_em?: string | null
          celular?: string | null
          codigo_entrada?: string
          confirmado_em?: string | null
          convite_envio_em?: string | null
          criado_em?: string
          dias?: string[] | null
          email?: string | null
          id?: string
          indicado_por?: string | null
          lembrete_whatsapp?: boolean
          lembrete_whatsapp_em?: string | null
          lista_id?: string
          nome?: string
          primeiro_toque_em?: string | null
          recusado_em?: string | null
          situacao?: string
          token?: string
          toques?: number
          ultimo_toque_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "convite_convidados_indicado_por_fkey"
            columns: ["indicado_por"]
            isOneToOne: false
            referencedRelation: "convite_convidados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "convite_convidados_lista_id_fkey"
            columns: ["lista_id"]
            isOneToOne: false
            referencedRelation: "convite_listas"
            referencedColumns: ["id"]
          },
        ]
      }
      convite_envios: {
        Row: {
          aberto_em: string | null
          convidado_id: string
          criado_em: string
          destino: string
          devolvido_em: string | null
          entregue_em: string | null
          enviado_em: string | null
          enviado_por: string | null
          erro: string | null
          id: string
          resend_id: string | null
          situacao: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          aberto_em?: string | null
          convidado_id: string
          criado_em?: string
          destino: string
          devolvido_em?: string | null
          entregue_em?: string | null
          enviado_em?: string | null
          enviado_por?: string | null
          erro?: string | null
          id?: string
          resend_id?: string | null
          situacao?: string
          tipo: string
        }
        Update: {
          aberto_em?: string | null
          convidado_id?: string
          criado_em?: string
          destino?: string
          devolvido_em?: string | null
          entregue_em?: string | null
          enviado_em?: string | null
          enviado_por?: string | null
          erro?: string | null
          id?: string
          resend_id?: string | null
          situacao?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "convite_envios_convidado_id_fkey"
            columns: ["convidado_id"]
            isOneToOne: false
            referencedRelation: "convite_convidados"
            referencedColumns: ["id"]
          },
        ]
      }
      convite_faciais: {
        Row: {
          aceite_em: string
          aceite_ip: string | null
          aceite_navegador: string | null
          aceite_versao: string
          apagada_em: string | null
          apagada_por: string | null
          assinatura: number[] | null
          atualizado_em: string
          convidado_id: string
          criado_em: string
          falha_motivo: string | null
          foto_path: string | null
          modelo: string | null
          preparada_em: string | null
        }
        ComputedFields: never
        Insert: {
          aceite_em: string
          aceite_ip?: string | null
          aceite_navegador?: string | null
          aceite_versao: string
          apagada_em?: string | null
          apagada_por?: string | null
          assinatura?: number[] | null
          atualizado_em?: string
          convidado_id: string
          criado_em?: string
          falha_motivo?: string | null
          foto_path?: string | null
          modelo?: string | null
          preparada_em?: string | null
        }
        Update: {
          aceite_em?: string
          aceite_ip?: string | null
          aceite_navegador?: string | null
          aceite_versao?: string
          apagada_em?: string | null
          apagada_por?: string | null
          assinatura?: number[] | null
          atualizado_em?: string
          convidado_id?: string
          criado_em?: string
          falha_motivo?: string | null
          foto_path?: string | null
          modelo?: string | null
          preparada_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "convite_faciais_convidado_id_fkey"
            columns: ["convidado_id"]
            isOneToOne: true
            referencedRelation: "convite_convidados"
            referencedColumns: ["id"]
          },
        ]
      }
      convite_ingressos: {
        Row: {
          ativo: boolean
          convidado_id: string
          criado_em: string
          email_norm: string | null
          event_id: string
          id: string
          order_id: string
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          convidado_id: string
          criado_em?: string
          email_norm?: string | null
          event_id: string
          id?: string
          order_id: string
          ticket_id: string
        }
        Update: {
          ativo?: boolean
          convidado_id?: string
          criado_em?: string
          email_norm?: string | null
          event_id?: string
          id?: string
          order_id?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "convite_ingressos_convidado_id_fkey"
            columns: ["convidado_id"]
            isOneToOne: false
            referencedRelation: "convite_convidados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "convite_ingressos_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "convite_ingressos_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "convite_ingressos_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: true
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      convite_lista_eventos: {
        Row: {
          criado_em: string
          event_id: string
          id: string
          lista_id: string
          lot_id: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          event_id: string
          id?: string
          lista_id: string
          lot_id: string
        }
        Update: {
          criado_em?: string
          event_id?: string
          id?: string
          lista_id?: string
          lot_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "convite_lista_eventos_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "convite_lista_eventos_lista_id_fkey"
            columns: ["lista_id"]
            isOneToOne: false
            referencedRelation: "convite_listas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "convite_lista_eventos_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: true
            referencedRelation: "event_lots"
            referencedColumns: ["id"]
          },
        ]
      }
      convite_listas: {
        Row: {
          acompanhantes: number
          ativa: boolean
          campanha_id: string
          criado_em: string
          id: string
          marca_dias: boolean
          nome: string
          tipo: string
          token: string | null
          toques: number
        }
        ComputedFields: never
        Insert: {
          acompanhantes?: number
          ativa?: boolean
          campanha_id: string
          criado_em?: string
          id?: string
          marca_dias?: boolean
          nome: string
          tipo?: string
          token?: string | null
          toques?: number
        }
        Update: {
          acompanhantes?: number
          ativa?: boolean
          campanha_id?: string
          criado_em?: string
          id?: string
          marca_dias?: boolean
          nome?: string
          tipo?: string
          token?: string | null
          toques?: number
        }
        Relationships: [
          {
            foreignKeyName: "convite_listas_campanha_id_fkey"
            columns: ["campanha_id"]
            isOneToOne: false
            referencedRelation: "convite_campanhas"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_rate_versions: {
        Row: {
          adquirente: string
          created_at: string
          id: string
          mode: string
          notas: string | null
          vigente_desde: string
        }
        ComputedFields: never
        Insert: {
          adquirente: string
          created_at?: string
          id?: string
          mode: string
          notas?: string | null
          vigente_desde: string
        }
        Update: {
          adquirente?: string
          created_at?: string
          id?: string
          mode?: string
          notas?: string | null
          vigente_desde?: string
        }
        Relationships: []
      }
      credit_rates: {
        Row: {
          brand_group: string
          installments: number
          rate_ppm: number
          version_id: string
        }
        ComputedFields: never
        Insert: {
          brand_group?: string
          installments: number
          rate_ppm: number
          version_id: string
        }
        Update: {
          brand_group?: string
          installments?: number
          rate_ppm?: number
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_rates_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "credit_rate_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      donation_campaign_progress: {
        Row: {
          event_slug: string
          goal_amount_cents: number
          raised_amount_cents: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          event_slug: string
          goal_amount_cents: number
          raised_amount_cents: number
          updated_at?: string
        }
        Update: {
          event_slug?: string
          goal_amount_cents?: number
          raised_amount_cents?: number
          updated_at?: string
        }
        Relationships: []
      }
      donation_click_events: {
        Row: {
          button: string
          created_at: string
          event_slug: string
          id: string
        }
        ComputedFields: never
        Insert: {
          button: string
          created_at?: string
          event_slug: string
          id?: string
        }
        Update: {
          button?: string
          created_at?: string
          event_slug?: string
          id?: string
        }
        Relationships: []
      }
      door_sales: {
        Row: {
          created_at: string
          event_id: string
          id: string
          lot_id: string
          notes: string | null
          operator_id: string
          payment_method: string
          quantity: number
          total_amount: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          lot_id: string
          notes?: string | null
          operator_id: string
          payment_method?: string
          quantity?: number
          total_amount: number
          unit_price: number
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          lot_id?: string
          notes?: string | null
          operator_id?: string
          payment_method?: string
          quantity?: number
          total_amount?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "door_sales_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "door_sales_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "event_lots"
            referencedColumns: ["id"]
          },
        ]
      }
      email_verification_codes: {
        Row: {
          code: string
          cpf: string | null
          created_at: string | null
          email: string
          expires_at: string
          id: string
          name: string | null
          verified: boolean | null
        }
        ComputedFields: never
        Insert: {
          code: string
          cpf?: string | null
          created_at?: string | null
          email: string
          expires_at: string
          id?: string
          name?: string | null
          verified?: boolean | null
        }
        Update: {
          code?: string
          cpf?: string | null
          created_at?: string | null
          email?: string
          expires_at?: string
          id?: string
          name?: string | null
          verified?: boolean | null
        }
        Relationships: []
      }
      entregas_whatsapp: {
        Row: {
          atualizado_em: string
          criado_em: string
          destino: string
          enviado_em: string | null
          id: string
          mensagens_enviadas: number
          order_id: string
          proximo_em: string
          status: string
          tentativas: number
          ultimo_erro: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          criado_em?: string
          destino: string
          enviado_em?: string | null
          id?: string
          mensagens_enviadas?: number
          order_id: string
          proximo_em?: string
          status?: string
          tentativas?: number
          ultimo_erro?: string | null
          user_id?: string | null
        }
        Update: {
          atualizado_em?: string
          criado_em?: string
          destino?: string
          enviado_em?: string | null
          id?: string
          mensagens_enviadas?: number
          order_id?: string
          proximo_em?: string
          status?: string
          tentativas?: number
          ultimo_erro?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "entregas_whatsapp_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      event_bundle_items: {
        Row: {
          bundle_id: string
          event_product_id: string | null
          id: string
          kind: string
          lot_id: string | null
          quantity: number
          unit_face_share: number
        }
        ComputedFields: never
        Insert: {
          bundle_id: string
          event_product_id?: string | null
          id?: string
          kind: string
          lot_id?: string | null
          quantity?: number
          unit_face_share: number
        }
        Update: {
          bundle_id?: string
          event_product_id?: string | null
          id?: string
          kind?: string
          lot_id?: string | null
          quantity?: number
          unit_face_share?: number
        }
        Relationships: [
          {
            foreignKeyName: "event_bundle_items_bundle_id_fkey"
            columns: ["bundle_id"]
            isOneToOne: false
            referencedRelation: "event_bundles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_bundle_items_event_product_id_fkey"
            columns: ["event_product_id"]
            isOneToOne: false
            referencedRelation: "event_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_bundle_items_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "event_lots"
            referencedColumns: ["id"]
          },
        ]
      }
      event_bundles: {
        Row: {
          created_at: string
          description: string | null
          event_id: string
          id: string
          image_url: string | null
          name: string
          price: number
          sort_order: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          event_id: string
          id?: string
          image_url?: string | null
          name: string
          price: number
          sort_order?: number
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          event_id?: string
          id?: string
          image_url?: string | null
          name?: string
          price?: number
          sort_order?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_bundles_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_coupons: {
        Row: {
          code: string
          created_at: string
          discount_type: string
          discount_value: number
          event_id: string
          id: string
          is_active: boolean
          max_uses: number | null
          updated_at: string
          uses_count: number
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          discount_type: string
          discount_value: number
          event_id: string
          id?: string
          is_active?: boolean
          max_uses?: number | null
          updated_at?: string
          uses_count?: number
          valid_until?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          discount_type?: string
          discount_value?: number
          event_id?: string
          id?: string
          is_active?: boolean
          max_uses?: number | null
          updated_at?: string
          uses_count?: number
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_coupons_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_days: {
        Row: {
          closes_at: string
          created_at: string
          day_date: string
          event_id: string
          id: string
          label: string | null
          opens_at: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          closes_at: string
          created_at?: string
          day_date: string
          event_id: string
          id?: string
          label?: string | null
          opens_at: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          closes_at?: string
          created_at?: string
          day_date?: string
          event_id?: string
          id?: string
          label?: string | null
          opens_at?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_days_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_fee_overrides: {
        Row: {
          created_at: string
          created_by: string | null
          event_id: string
          fee_fixed: number
          fee_percent: number
          id: string
          notes: string | null
          payment_method: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          event_id: string
          fee_fixed?: number
          fee_percent?: number
          id?: string
          notes?: string | null
          payment_method: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          event_id?: string
          fee_fixed?: number
          fee_percent?: number
          id?: string
          notes?: string | null
          payment_method?: string
          updated_at?: string
        }
        Relationships: []
      }
      event_likes: {
        Row: {
          anonymous_id: string
          created_at: string | null
          event_id: string
          id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_id: string
          created_at?: string | null
          event_id: string
          id?: string
          user_id?: string | null
        }
        Update: {
          anonymous_id?: string
          created_at?: string | null
          event_id?: string
          id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_likes_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_lots: {
        Row: {
          covers_all_days: boolean
          created_at: string
          description: string | null
          end_date: string | null
          escondido: boolean
          event_day_id: string | null
          event_id: string
          fake_scarcity_enabled: boolean | null
          fake_scarcity_percentage: number | null
          group_ticket_enabled: boolean
          group_ticket_quantity: number
          id: string
          is_active: boolean | null
          manually_sold_out: boolean
          max_parcelas: number | null
          modo_taxa: string
          name: string
          original_price: number | null
          parcelas_sem_juros: number | null
          price: number
          reserved_quantity: number
          retirada_max_por_cpf: number
          retirada_publica: boolean
          sales_start_type: string
          sector_name: string
          sold_quantity: number
          start_date: string | null
          starts_after_lot_id: string | null
          total_quantity: number
        }
        ComputedFields: never
        Insert: {
          covers_all_days?: boolean
          created_at?: string
          description?: string | null
          end_date?: string | null
          escondido?: boolean
          event_day_id?: string | null
          event_id: string
          fake_scarcity_enabled?: boolean | null
          fake_scarcity_percentage?: number | null
          group_ticket_enabled?: boolean
          group_ticket_quantity?: number
          id?: string
          is_active?: boolean | null
          manually_sold_out?: boolean
          max_parcelas?: number | null
          modo_taxa?: string
          name: string
          original_price?: number | null
          parcelas_sem_juros?: number | null
          price: number
          reserved_quantity?: number
          retirada_max_por_cpf?: number
          retirada_publica?: boolean
          sales_start_type?: string
          sector_name?: string
          sold_quantity?: number
          start_date?: string | null
          starts_after_lot_id?: string | null
          total_quantity: number
        }
        Update: {
          covers_all_days?: boolean
          created_at?: string
          description?: string | null
          end_date?: string | null
          escondido?: boolean
          event_day_id?: string | null
          event_id?: string
          fake_scarcity_enabled?: boolean | null
          fake_scarcity_percentage?: number | null
          group_ticket_enabled?: boolean
          group_ticket_quantity?: number
          id?: string
          is_active?: boolean | null
          manually_sold_out?: boolean
          max_parcelas?: number | null
          modo_taxa?: string
          name?: string
          original_price?: number | null
          parcelas_sem_juros?: number | null
          price?: number
          reserved_quantity?: number
          retirada_max_por_cpf?: number
          retirada_publica?: boolean
          sales_start_type?: string
          sector_name?: string
          sold_quantity?: number
          start_date?: string | null
          starts_after_lot_id?: string | null
          total_quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "event_lots_event_day_id_fkey"
            columns: ["event_day_id"]
            isOneToOne: false
            referencedRelation: "event_days"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_lots_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_lots_starts_after_lot_id_fkey"
            columns: ["starts_after_lot_id"]
            isOneToOne: false
            referencedRelation: "event_lots"
            referencedColumns: ["id"]
          },
        ]
      }
      event_product_stock: {
        Row: {
          created_at: string
          event_product_id: string
          id: string
          is_active: boolean
          reserved_quantity: number
          sold_quantity: number
          total_quantity: number
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_product_id: string
          id?: string
          is_active?: boolean
          reserved_quantity?: number
          sold_quantity?: number
          total_quantity?: number
          variant_id?: string | null
        }
        Update: {
          created_at?: string
          event_product_id?: string
          id?: string
          is_active?: boolean
          reserved_quantity?: number
          sold_quantity?: number
          total_quantity?: number
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_product_stock_event_product_id_fkey"
            columns: ["event_product_id"]
            isOneToOne: false
            referencedRelation: "event_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_product_stock_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "producer_product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      event_products: {
        Row: {
          created_at: string
          event_id: string
          fulfillment: string | null
          fulfillment_info: string | null
          id: string
          modo_taxa: string
          price: number | null
          product_id: string
          sort_order: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          fulfillment?: string | null
          fulfillment_info?: string | null
          id?: string
          modo_taxa?: string
          price?: number | null
          product_id: string
          sort_order?: number
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          event_id?: string
          fulfillment?: string | null
          fulfillment_info?: string | null
          id?: string
          modo_taxa?: string
          price?: number | null
          product_id?: string
          sort_order?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_products_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "producer_products"
            referencedColumns: ["id"]
          },
        ]
      }
      event_seat_pricing: {
        Row: {
          created_at: string
          event_id: string
          global_base_multiplier: number | null
          notes: string | null
          seat_types_enabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          global_base_multiplier?: number | null
          notes?: string | null
          seat_types_enabled?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          event_id?: string
          global_base_multiplier?: number | null
          notes?: string | null
          seat_types_enabled?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_seat_pricing_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_seats: {
        Row: {
          base_capacity: number | null
          base_price: number | null
          code: string | null
          color: string | null
          created_at: string
          event_id: string
          extra_price: number | null
          height: number | null
          held_by_user_id: string | null
          hold_expires_at: string | null
          hold_token: string | null
          icon: string | null
          id: string
          label: string | null
          manual_close_reason: string | null
          manual_holder_name: string | null
          manual_holder_notes: string | null
          manual_holder_phone: string | null
          manually_closed_at: string | null
          manually_closed_by: string | null
          max_capacity: number | null
          order_id: string | null
          pending_order_id: string | null
          radius: number | null
          rotation: number
          seat_type_id: string | null
          seat_type_name: string | null
          shape: string | null
          sold_order_id: string | null
          status: string
          updated_at: string
          venue_seat_id: string | null
          width: number | null
          wristbands_delivered_at: string | null
          wristbands_delivered_by: string | null
          wristbands_delivered_to: string | null
          wristbands_printed_at: string | null
          x: number | null
          y: number | null
        }
        ComputedFields: never
        Insert: {
          base_capacity?: number | null
          base_price?: number | null
          code?: string | null
          color?: string | null
          created_at?: string
          event_id: string
          extra_price?: number | null
          height?: number | null
          held_by_user_id?: string | null
          hold_expires_at?: string | null
          hold_token?: string | null
          icon?: string | null
          id?: string
          label?: string | null
          manual_close_reason?: string | null
          manual_holder_name?: string | null
          manual_holder_notes?: string | null
          manual_holder_phone?: string | null
          manually_closed_at?: string | null
          manually_closed_by?: string | null
          max_capacity?: number | null
          order_id?: string | null
          pending_order_id?: string | null
          radius?: number | null
          rotation?: number
          seat_type_id?: string | null
          seat_type_name?: string | null
          shape?: string | null
          sold_order_id?: string | null
          status?: string
          updated_at?: string
          venue_seat_id?: string | null
          width?: number | null
          wristbands_delivered_at?: string | null
          wristbands_delivered_by?: string | null
          wristbands_delivered_to?: string | null
          wristbands_printed_at?: string | null
          x?: number | null
          y?: number | null
        }
        Update: {
          base_capacity?: number | null
          base_price?: number | null
          code?: string | null
          color?: string | null
          created_at?: string
          event_id?: string
          extra_price?: number | null
          height?: number | null
          held_by_user_id?: string | null
          hold_expires_at?: string | null
          hold_token?: string | null
          icon?: string | null
          id?: string
          label?: string | null
          manual_close_reason?: string | null
          manual_holder_name?: string | null
          manual_holder_notes?: string | null
          manual_holder_phone?: string | null
          manually_closed_at?: string | null
          manually_closed_by?: string | null
          max_capacity?: number | null
          order_id?: string | null
          pending_order_id?: string | null
          radius?: number | null
          rotation?: number
          seat_type_id?: string | null
          seat_type_name?: string | null
          shape?: string | null
          sold_order_id?: string | null
          status?: string
          updated_at?: string
          venue_seat_id?: string | null
          width?: number | null
          wristbands_delivered_at?: string | null
          wristbands_delivered_by?: string | null
          wristbands_delivered_to?: string | null
          wristbands_printed_at?: string | null
          x?: number | null
          y?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "event_seats_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_seats_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_seats_seat_type_id_fkey"
            columns: ["seat_type_id"]
            isOneToOne: false
            referencedRelation: "seat_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_seats_venue_seat_id_fkey"
            columns: ["venue_seat_id"]
            isOneToOne: false
            referencedRelation: "venue_seats"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          abada_enabled: boolean
          address: string | null
          auth_flow: string
          category: string | null
          city: string
          created_at: string
          date: string
          description: string | null
          end_date: string | null
          end_time: string | null
          event_type: string
          fake_scarcity_enabled: boolean | null
          fake_scarcity_percentage: number | null
          id: string
          image_url: string | null
          is_hot: boolean | null
          is_public: boolean
          map_snapshot: Json | null
          map_snapshot_at: string | null
          mesa_reserva_description: string | null
          payment_provider: string
          producer_id: string
          producer_profile_id: string | null
          seat_map_public: boolean
          seat_noun: string | null
          short_description: string | null
          slug: string | null
          state: string
          status: string
          table_map_id: string | null
          time: string
          title: string
          updated_at: string
          venue: string
          venue_id: string | null
        }
        ComputedFields: never
        Insert: {
          abada_enabled?: boolean
          address?: string | null
          auth_flow?: string
          category?: string | null
          city: string
          created_at?: string
          date: string
          description?: string | null
          end_date?: string | null
          end_time?: string | null
          event_type?: string
          fake_scarcity_enabled?: boolean | null
          fake_scarcity_percentage?: number | null
          id?: string
          image_url?: string | null
          is_hot?: boolean | null
          is_public?: boolean
          map_snapshot?: Json | null
          map_snapshot_at?: string | null
          mesa_reserva_description?: string | null
          payment_provider?: string
          producer_id: string
          producer_profile_id?: string | null
          seat_map_public?: boolean
          seat_noun?: string | null
          short_description?: string | null
          slug?: string | null
          state: string
          status?: string
          table_map_id?: string | null
          time: string
          title: string
          updated_at?: string
          venue: string
          venue_id?: string | null
        }
        Update: {
          abada_enabled?: boolean
          address?: string | null
          auth_flow?: string
          category?: string | null
          city?: string
          created_at?: string
          date?: string
          description?: string | null
          end_date?: string | null
          end_time?: string | null
          event_type?: string
          fake_scarcity_enabled?: boolean | null
          fake_scarcity_percentage?: number | null
          id?: string
          image_url?: string | null
          is_hot?: boolean | null
          is_public?: boolean
          map_snapshot?: Json | null
          map_snapshot_at?: string | null
          mesa_reserva_description?: string | null
          payment_provider?: string
          producer_id?: string
          producer_profile_id?: string | null
          seat_map_public?: boolean
          seat_noun?: string | null
          short_description?: string | null
          slug?: string | null
          state?: string
          status?: string
          table_map_id?: string | null
          time?: string
          title?: string
          updated_at?: string
          venue?: string
          venue_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "events_producer_id_fkey"
            columns: ["producer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_producer_profile_id_fkey"
            columns: ["producer_profile_id"]
            isOneToOne: false
            referencedRelation: "producer_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_table_map_id_fkey"
            columns: ["table_map_id"]
            isOneToOne: false
            referencedRelation: "table_maps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      facial_descriptor_falhas: {
        Row: {
          created_at: string
          motivo: string
          photo_path: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          motivo: string
          photo_path: string
          profile_id: string
        }
        Update: {
          created_at?: string
          motivo?: string
          photo_path?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "facial_descriptor_falhas_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      facial_descriptors: {
        Row: {
          created_at: string
          descritor: number[]
          modelo: string
          photo_path: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          descritor: number[]
          modelo: string
          photo_path: string
          profile_id: string
        }
        Update: {
          created_at?: string
          descritor?: number[]
          modelo?: string
          photo_path?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "facial_descriptors_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      facial_links: {
        Row: {
          canal: string
          criado_em: string
          expira_em: string
          id: string
          token_hash: string
          usado_em: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          canal?: string
          criado_em?: string
          expira_em: string
          id?: string
          token_hash: string
          usado_em?: string | null
          user_id: string
        }
        Update: {
          canal?: string
          criado_em?: string
          expira_em?: string
          id?: string
          token_hash?: string
          usado_em?: string | null
          user_id?: string
        }
        Relationships: []
      }
      guest_list_entries: {
        Row: {
          added_by: string
          checked_in_at: string | null
          created_at: string
          guest_list_id: string
          id: string
          name: string
          status: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string
          checked_in_at?: string | null
          created_at?: string
          guest_list_id: string
          id?: string
          name: string
          status?: string
        }
        Update: {
          added_by?: string
          checked_in_at?: string | null
          created_at?: string
          guest_list_id?: string
          id?: string
          name?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_list_entries_guest_list_id_fkey"
            columns: ["guest_list_id"]
            isOneToOne: false
            referencedRelation: "guest_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_lists: {
        Row: {
          created_at: string
          event_id: string
          id: string
          is_active: boolean
          max_guests: number | null
          name: string
          public_slug: string
          updated_at: string
          valid_until_time: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          is_active?: boolean
          max_guests?: number | null
          name: string
          public_slug: string
          updated_at?: string
          valid_until_time: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          is_active?: boolean
          max_guests?: number | null
          name?: string
          public_slug?: string
          updated_at?: string
          valid_until_time?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_lists_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      health_alert_throttle: {
        Row: {
          alert_key: string
          id: string
          last_sent_at: string
        }
        ComputedFields: never
        Insert: {
          alert_key: string
          id?: string
          last_sent_at?: string
        }
        Update: {
          alert_key?: string
          id?: string
          last_sent_at?: string
        }
        Relationships: []
      }
      landing_leads: {
        Row: {
          cidade: string
          created_at: string
          id: string
          nome: string
          status: string
          telefone: string
          tipo_evento: string
        }
        ComputedFields: never
        Insert: {
          cidade: string
          created_at?: string
          id?: string
          nome: string
          status?: string
          telefone: string
          tipo_evento: string
        }
        Update: {
          cidade?: string
          created_at?: string
          id?: string
          nome?: string
          status?: string
          telefone?: string
          tipo_evento?: string
        }
        Relationships: []
      }
      lgpd_limpezas: {
        Row: {
          aviso_enviado_em: string | null
          aviso_erro: string | null
          aviso_pedido_id: number | null
          aviso_tentativas: number
          contagens: NonNullable<Json>
          erros: NonNullable<Json>
          id: number
          rodou_em: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          aviso_enviado_em?: string | null
          aviso_erro?: string | null
          aviso_pedido_id?: number | null
          aviso_tentativas?: number
          contagens?: NonNullable<Json>
          erros?: NonNullable<Json>
          id?: never
          rodou_em?: string
          tipo?: string
        }
        Update: {
          aviso_enviado_em?: string | null
          aviso_erro?: string | null
          aviso_pedido_id?: number | null
          aviso_tentativas?: number
          contagens?: NonNullable<Json>
          erros?: NonNullable<Json>
          id?: never
          rodou_em?: string
          tipo?: string
        }
        Relationships: []
      }
      links_de_venda: {
        Row: {
          cancelado_em: string | null
          cancelado_por: string | null
          criado_em: string
          criado_por: string | null
          event_id: string
          expira_em: string
          id: string
          itens: NonNullable<Json>
          nota: string | null
          token: string
          _situacao_do_link_de_venda: string | null
        }
        ComputedFields: "_situacao_do_link_de_venda"
        Insert: {
          cancelado_em?: string | null
          cancelado_por?: string | null
          criado_em?: string
          criado_por?: string | null
          event_id: string
          expira_em: string
          id?: string
          itens: NonNullable<Json>
          nota?: string | null
          token: string
        }
        Update: {
          cancelado_em?: string | null
          cancelado_por?: string | null
          criado_em?: string
          criado_por?: string | null
          event_id?: string
          expira_em?: string
          id?: string
          itens?: NonNullable<Json>
          nota?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "links_de_venda_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      listas_alunos: {
        Row: {
          abre_em: string
          apagar_dados_em: string
          criado_em: string
          dados_apagados_em: string | null
          id: string
          limite_por_aluno: number
          nome: string
          pagina_slug: string | null
          pagina_titulo: string | null
          trava_ligada: boolean
        }
        ComputedFields: never
        Insert: {
          abre_em: string
          apagar_dados_em: string
          criado_em?: string
          dados_apagados_em?: string | null
          id?: string
          limite_por_aluno?: number
          nome: string
          pagina_slug?: string | null
          pagina_titulo?: string | null
          trava_ligada?: boolean
        }
        Update: {
          abre_em?: string
          apagar_dados_em?: string
          criado_em?: string
          dados_apagados_em?: string | null
          id?: string
          limite_por_aluno?: number
          nome?: string
          pagina_slug?: string | null
          pagina_titulo?: string | null
          trava_ligada?: boolean
        }
        Relationships: []
      }
      listas_alunos_eventos: {
        Row: {
          event_id: string
          lista_id: string
          sessao: number
        }
        ComputedFields: never
        Insert: {
          event_id: string
          lista_id: string
          sessao: number
        }
        Update: {
          event_id?: string
          lista_id?: string
          sessao?: number
        }
        Relationships: [
          {
            foreignKeyName: "listas_alunos_eventos_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listas_alunos_eventos_lista_id_fkey"
            columns: ["lista_id"]
            isOneToOne: false
            referencedRelation: "listas_alunos"
            referencedColumns: ["id"]
          },
        ]
      }
      map_objects: {
        Row: {
          created_at: string
          fill_color: string | null
          font_size: number | null
          height: number | null
          icon_name: string | null
          id: string
          image_url: string | null
          is_active: boolean
          object_type: string
          rotation: number
          stroke_color: string | null
          stroke_width: number | null
          table_map_id: string
          text_content: string | null
          width: number | null
          x: number
          y: number
          z_index: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fill_color?: string | null
          font_size?: number | null
          height?: number | null
          icon_name?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          object_type: string
          rotation?: number
          stroke_color?: string | null
          stroke_width?: number | null
          table_map_id: string
          text_content?: string | null
          width?: number | null
          x?: number
          y?: number
          z_index?: number
        }
        Update: {
          created_at?: string
          fill_color?: string | null
          font_size?: number | null
          height?: number | null
          icon_name?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          object_type?: string
          rotation?: number
          stroke_color?: string | null
          stroke_width?: number | null
          table_map_id?: string
          text_content?: string | null
          width?: number | null
          x?: number
          y?: number
          z_index?: number
        }
        Relationships: [
          {
            foreignKeyName: "map_objects_table_map_id_fkey"
            columns: ["table_map_id"]
            isOneToOne: false
            referencedRelation: "table_maps"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_capi_envios: {
        Row: {
          enviado_em: string
          motivo: string | null
          order_id: string
          pixel_id: string | null
          resposta: Json | null
          sucesso: boolean
        }
        ComputedFields: never
        Insert: {
          enviado_em?: string
          motivo?: string | null
          order_id: string
          pixel_id?: string | null
          resposta?: Json | null
          sucesso: boolean
        }
        Update: {
          enviado_em?: string
          motivo?: string | null
          order_id?: string
          pixel_id?: string | null
          resposta?: Json | null
          sucesso?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "meta_capi_envios_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_webhook_events: {
        Row: {
          id: string
          mp_payment_id: string
          mp_status: string
          order_id: string | null
          outcome: string
          payload: NonNullable<Json>
          processed_at: string
          request_id: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          mp_payment_id: string
          mp_status: string
          order_id?: string | null
          outcome: string
          payload: NonNullable<Json>
          processed_at?: string
          request_id?: string | null
        }
        Update: {
          id?: string
          mp_payment_id?: string
          mp_status?: string
          order_id?: string | null
          outcome?: string
          payload?: NonNullable<Json>
          processed_at?: string
          request_id?: string | null
        }
        Relationships: []
      }
      order_credit_terms: {
        Row: {
          brand_group: string | null
          brand_raw: string | null
          captured_at: string
          installments: number
          method: string
          order_id: string
          parcelas_sem_juros: number
          provider: string
        }
        ComputedFields: never
        Insert: {
          brand_group?: string | null
          brand_raw?: string | null
          captured_at?: string
          installments?: number
          method: string
          order_id: string
          parcelas_sem_juros?: number
          provider: string
        }
        Update: {
          brand_group?: string | null
          brand_raw?: string | null
          captured_at?: string
          installments?: number
          method?: string
          order_id?: string
          parcelas_sem_juros?: number
          provider?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_credit_terms_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_email_notifications: {
        Row: {
          attempt_count: number
          claimed_at: string
          created_at: string
          error_code: string | null
          error_message: string | null
          id: string
          kind: string
          order_id: string
          recipient_email: string | null
          resend_email_id: string | null
          sent_at: string | null
          source: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          claimed_at: string
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          kind?: string
          order_id: string
          recipient_email?: string | null
          resend_email_id?: string | null
          sent_at?: string | null
          source?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempt_count?: number
          claimed_at?: string
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          kind?: string
          order_id?: string
          recipient_email?: string | null
          resend_email_id?: string | null
          sent_at?: string | null
          source?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      order_line_face: {
        Row: {
          captured_at: string
          id: string
          lot_id: string | null
          lot_name: string
          modo_taxa: string
          order_id: string
          quantity: number
          taxa_absorvida_pct: number | null
          unit_face: number
        }
        ComputedFields: never
        Insert: {
          captured_at?: string
          id?: string
          lot_id?: string | null
          lot_name: string
          modo_taxa: string
          order_id: string
          quantity: number
          taxa_absorvida_pct?: number | null
          unit_face: number
        }
        Update: {
          captured_at?: string
          id?: string
          lot_id?: string | null
          lot_name?: string
          modo_taxa?: string
          order_id?: string
          quantity?: number
          taxa_absorvida_pct?: number | null
          unit_face?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_line_face_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "event_lots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_line_face_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_product_items: {
        Row: {
          bundle_id: string | null
          created_at: string
          event_product_id: string
          id: string
          label_snapshot: string | null
          order_id: string
          quantity: number
          stock_id: string
          stock_state: string
          unit_face: number
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          bundle_id?: string | null
          created_at?: string
          event_product_id: string
          id?: string
          label_snapshot?: string | null
          order_id: string
          quantity?: number
          stock_id: string
          stock_state?: string
          unit_face: number
          variant_id?: string | null
        }
        Update: {
          bundle_id?: string | null
          created_at?: string
          event_product_id?: string
          id?: string
          label_snapshot?: string | null
          order_id?: string
          quantity?: number
          stock_id?: string
          stock_state?: string
          unit_face?: number
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_product_items_bundle_id_fkey"
            columns: ["bundle_id"]
            isOneToOne: false
            referencedRelation: "event_bundles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_product_items_event_product_id_fkey"
            columns: ["event_product_id"]
            isOneToOne: false
            referencedRelation: "event_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_product_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_product_items_stock_id_fkey"
            columns: ["stock_id"]
            isOneToOne: false
            referencedRelation: "event_product_stock"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_product_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "producer_product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          collaborator_id: string | null
          coupon_id: string | null
          created_at: string
          customer_cpf: string | null
          customer_email: string
          customer_name: string
          customer_phone: string | null
          discount_amount: number
          event_id: string
          expires_at: string | null
          id: string
          link_de_venda_id: string | null
          manual_fee_applied: boolean
          manual_payment_method: string | null
          manual_payment_note: string | null
          manual_sold_by: string | null
          mp_payment_id: string | null
          mp_status_detail: string | null
          payment_method: string | null
          pos_authorization_code: string | null
          pos_card_brand: string | null
          pos_nsu: string | null
          pos_nsu_host: string | null
          pos_terminal_id: string | null
          provider_authorization_code: string | null
          provider_pix_code: string | null
          provider_transaction_id: string | null
          retirada_por_link: boolean
          review_flagged_at: string | null
          review_reason: Json | null
          review_status: string | null
          sale_origin: string
          service_fee_amount: number
          status: string
          total_amount: number
          updated_at: string
          user_id: string | null
          order_producer_value: number | null
          order_producer_value_bruto: number | null
          taxa_do_dinheiro_do_pedido: number | null
        }
        ComputedFields:
          | "order_producer_value"
          | "order_producer_value_bruto"
          | "taxa_do_dinheiro_do_pedido"
        Insert: {
          collaborator_id?: string | null
          coupon_id?: string | null
          created_at?: string
          customer_cpf?: string | null
          customer_email: string
          customer_name: string
          customer_phone?: string | null
          discount_amount?: number
          event_id: string
          expires_at?: string | null
          id?: string
          link_de_venda_id?: string | null
          manual_fee_applied?: boolean
          manual_payment_method?: string | null
          manual_payment_note?: string | null
          manual_sold_by?: string | null
          mp_payment_id?: string | null
          mp_status_detail?: string | null
          payment_method?: string | null
          pos_authorization_code?: string | null
          pos_card_brand?: string | null
          pos_nsu?: string | null
          pos_nsu_host?: string | null
          pos_terminal_id?: string | null
          provider_authorization_code?: string | null
          provider_pix_code?: string | null
          provider_transaction_id?: string | null
          retirada_por_link?: boolean
          review_flagged_at?: string | null
          review_reason?: Json | null
          review_status?: string | null
          sale_origin?: string
          service_fee_amount?: number
          status?: string
          total_amount?: number
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          collaborator_id?: string | null
          coupon_id?: string | null
          created_at?: string
          customer_cpf?: string | null
          customer_email?: string
          customer_name?: string
          customer_phone?: string | null
          discount_amount?: number
          event_id?: string
          expires_at?: string | null
          id?: string
          link_de_venda_id?: string | null
          manual_fee_applied?: boolean
          manual_payment_method?: string | null
          manual_payment_note?: string | null
          manual_sold_by?: string | null
          mp_payment_id?: string | null
          mp_status_detail?: string | null
          payment_method?: string | null
          pos_authorization_code?: string | null
          pos_card_brand?: string | null
          pos_nsu?: string | null
          pos_nsu_host?: string | null
          pos_terminal_id?: string | null
          provider_authorization_code?: string | null
          provider_pix_code?: string | null
          provider_transaction_id?: string | null
          retirada_por_link?: boolean
          review_flagged_at?: string | null
          review_reason?: Json | null
          review_status?: string | null
          sale_origin?: string
          service_fee_amount?: number
          status?: string
          total_amount?: number
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "event_coupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_link_de_venda_id_fkey"
            columns: ["link_de_venda_id"]
            isOneToOne: false
            referencedRelation: "links_de_venda"
            referencedColumns: ["id"]
          },
        ]
      }
      password_reset_codes: {
        Row: {
          code: string
          created_at: string
          email: string
          expires_at: string
          id: string
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          email: string
          expires_at: string
          id?: string
          verified?: boolean
        }
        Update: {
          code?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          verified?: boolean
        }
        Relationships: []
      }
      payout_avisos: {
        Row: {
          canal: string
          created_at: string
          destino: string | null
          enviado_em: string | null
          id: string
          payout_id: string
          tentativas: number
          ultimo_erro: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          canal: string
          created_at?: string
          destino?: string | null
          enviado_em?: string | null
          id?: string
          payout_id: string
          tentativas?: number
          ultimo_erro?: string | null
          updated_at?: string
        }
        Update: {
          canal?: string
          created_at?: string
          destino?: string | null
          enviado_em?: string | null
          id?: string
          payout_id?: string
          tentativas?: number
          ultimo_erro?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payout_avisos_payout_id_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "payouts"
            referencedColumns: ["id"]
          },
        ]
      }
      payouts: {
        Row: {
          bank_account_snapshot: Json | null
          created_at: string
          created_by: string | null
          event_id: string | null
          gross_amount: number
          id: string
          net_amount: number
          notes: string | null
          paid_at: string | null
          period_end: string
          period_start: string
          platform_fee: number
          producer_profile_id: string
          receipt_url: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bank_account_snapshot?: Json | null
          created_at?: string
          created_by?: string | null
          event_id?: string | null
          gross_amount?: number
          id?: string
          net_amount?: number
          notes?: string | null
          paid_at?: string | null
          period_end: string
          period_start: string
          platform_fee?: number
          producer_profile_id: string
          receipt_url?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          bank_account_snapshot?: Json | null
          created_at?: string
          created_by?: string | null
          event_id?: string | null
          gross_amount?: number
          id?: string
          net_amount?: number
          notes?: string | null
          paid_at?: string | null
          period_end?: string
          period_start?: string
          platform_fee?: number
          producer_profile_id?: string
          receipt_url?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payouts_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payouts_producer_profile_id_fkey"
            columns: ["producer_profile_id"]
            isOneToOne: false
            referencedRelation: "producer_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_settings: {
        Row: {
          id: string
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id?: string
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Update: {
          id?: string
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      producer_bank_accounts: {
        Row: {
          account_holder_document: string | null
          account_holder_name: string
          account_number: string
          account_type: string
          agency: string
          bank_name: string
          created_at: string | null
          id: string
          pix_key: string
          pix_key_type: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_holder_document?: string | null
          account_holder_name?: string
          account_number?: string
          account_type?: string
          agency?: string
          bank_name?: string
          created_at?: string | null
          id?: string
          pix_key?: string
          pix_key_type?: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          account_holder_document?: string | null
          account_holder_name?: string
          account_number?: string
          account_type?: string
          agency?: string
          bank_name?: string
          created_at?: string | null
          id?: string
          pix_key?: string
          pix_key_type?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      producer_fee_overrides: {
        Row: {
          created_at: string
          created_by: string | null
          fee_fixed: number
          fee_percent: number
          id: string
          notes: string | null
          producer_profile_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          fee_fixed?: number
          fee_percent?: number
          id?: string
          notes?: string | null
          producer_profile_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          fee_fixed?: number
          fee_percent?: number
          id?: string
          notes?: string | null
          producer_profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "producer_fee_overrides_producer_profile_id_fkey"
            columns: ["producer_profile_id"]
            isOneToOne: false
            referencedRelation: "producer_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      producer_members: {
        Row: {
          created_at: string
          id: string
          invited_by: string | null
          producer_profile_id: string
          role: Database["public"]["Enums"]["producer_member_role"]
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          invited_by?: string | null
          producer_profile_id: string
          role?: Database["public"]["Enums"]["producer_member_role"]
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          invited_by?: string | null
          producer_profile_id?: string
          role?: Database["public"]["Enums"]["producer_member_role"]
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "producer_members_producer_profile_id_fkey"
            columns: ["producer_profile_id"]
            isOneToOne: false
            referencedRelation: "producer_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      producer_notes: {
        Row: {
          author_id: string
          content: string
          created_at: string
          id: string
          producer_profile_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          content: string
          created_at?: string
          id?: string
          producer_profile_id: string
        }
        Update: {
          author_id?: string
          content?: string
          created_at?: string
          id?: string
          producer_profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "producer_notes_producer_profile_id_fkey"
            columns: ["producer_profile_id"]
            isOneToOne: false
            referencedRelation: "producer_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      producer_product_variants: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          label: string
          product_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          label: string
          product_id: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          label?: string
          product_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "producer_product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "producer_products"
            referencedColumns: ["id"]
          },
        ]
      }
      producer_products: {
        Row: {
          base_price: number | null
          color: string | null
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          is_active: boolean
          kind: string
          name: string
          producer_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_price?: number | null
          color?: string | null
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          kind?: string
          name: string
          producer_id: string
          updated_at?: string
        }
        Update: {
          base_price?: number | null
          color?: string | null
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          kind?: string
          name?: string
          producer_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      producer_profiles: {
        Row: {
          admin_status: string
          brand_name: string
          created_at: string
          document: string | null
          documento_conferencia: string | null
          documento_conferencia_em: string | null
          email: string | null
          id: string
          legal_name: string | null
          logo_url: string | null
          loja_habilitada: boolean
          meta_pixel_id: string | null
          owner_user_id: string
          pagina_capa_url: string | null
          pagina_instagram: string | null
          pagina_sobre: string | null
          phone: string | null
          platform_fee_percent: number
          slug: string | null
          status: string
          tracking_enabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_status?: string
          brand_name: string
          created_at?: string
          document?: string | null
          documento_conferencia?: string | null
          documento_conferencia_em?: string | null
          email?: string | null
          id?: string
          legal_name?: string | null
          logo_url?: string | null
          loja_habilitada?: boolean
          meta_pixel_id?: string | null
          owner_user_id: string
          pagina_capa_url?: string | null
          pagina_instagram?: string | null
          pagina_sobre?: string | null
          phone?: string | null
          platform_fee_percent?: number
          slug?: string | null
          status?: string
          tracking_enabled?: boolean
          updated_at?: string
        }
        Update: {
          admin_status?: string
          brand_name?: string
          created_at?: string
          document?: string | null
          documento_conferencia?: string | null
          documento_conferencia_em?: string | null
          email?: string | null
          id?: string
          legal_name?: string | null
          logo_url?: string | null
          loja_habilitada?: boolean
          meta_pixel_id?: string | null
          owner_user_id?: string
          pagina_capa_url?: string | null
          pagina_instagram?: string | null
          pagina_sobre?: string | null
          phone?: string | null
          platform_fee_percent?: number
          slug?: string | null
          status?: string
          tracking_enabled?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      producer_stripe_accounts: {
        Row: {
          created_at: string
          id: string
          onboarding_completed: boolean
          pin_definido_em: string | null
          pin_email: string | null
          pin_hash: string | null
          stripe_account_id: string | null
          stripe_account_status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          onboarding_completed?: boolean
          pin_definido_em?: string | null
          pin_email?: string | null
          pin_hash?: string | null
          stripe_account_id?: string | null
          stripe_account_status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          onboarding_completed?: boolean
          pin_definido_em?: string | null
          pin_email?: string | null
          pin_hash?: string | null
          stripe_account_id?: string | null
          stripe_account_status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      producer_tracking_secrets: {
        Row: {
          meta_capi_token: string | null
          producer_profile_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          meta_capi_token?: string | null
          producer_profile_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          meta_capi_token?: string | null
          producer_profile_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "producer_tracking_secrets_producer_profile_id_fkey"
            columns: ["producer_profile_id"]
            isOneToOne: true
            referencedRelation: "producer_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      product_claims: {
        Row: {
          claim_code: string
          created_at: string
          event_id: string
          id: string
          order_id: string
          picked_up_at: string | null
          picked_up_by: string | null
          picked_up_by_name: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          claim_code?: string
          created_at?: string
          event_id: string
          id?: string
          order_id: string
          picked_up_at?: string | null
          picked_up_by?: string | null
          picked_up_by_name?: string | null
          status?: string
        }
        Update: {
          claim_code?: string
          created_at?: string
          event_id?: string
          id?: string
          order_id?: string
          picked_up_at?: string | null
          picked_up_by?: string | null
          picked_up_by_name?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_claims_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_claims_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          canal_preferido: string | null
          cpf: string | null
          created_at: string | null
          email: string
          email_confirmado_em: string | null
          facial_consent_at: string | null
          facial_photo_path: string | null
          facial_synced_at: string | null
          fbc: string | null
          fbp: string | null
          id: string
          marketing_consent: boolean | null
          marketing_consent_at: string | null
          marketing_consent_version: string | null
          nome_completo: string
          whatsapp: string
          whatsapp_confirmado_em: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          canal_preferido?: string | null
          cpf?: string | null
          created_at?: string | null
          email: string
          email_confirmado_em?: string | null
          facial_consent_at?: string | null
          facial_photo_path?: string | null
          facial_synced_at?: string | null
          fbc?: string | null
          fbp?: string | null
          id: string
          marketing_consent?: boolean | null
          marketing_consent_at?: string | null
          marketing_consent_version?: string | null
          nome_completo: string
          whatsapp: string
          whatsapp_confirmado_em?: string | null
        }
        Update: {
          avatar_url?: string | null
          canal_preferido?: string | null
          cpf?: string | null
          created_at?: string | null
          email?: string
          email_confirmado_em?: string | null
          facial_consent_at?: string | null
          facial_photo_path?: string | null
          facial_synced_at?: string | null
          fbc?: string | null
          fbp?: string | null
          id?: string
          marketing_consent?: boolean | null
          marketing_consent_at?: string | null
          marketing_consent_version?: string | null
          nome_completo?: string
          whatsapp?: string
          whatsapp_confirmado_em?: string | null
        }
        Relationships: []
      }
      reembolso_avisos: {
        Row: {
          canal: string
          created_at: string
          destino: string | null
          enviado_em: string | null
          id: string
          reembolso_id: string
          tentativas: number
          ultimo_erro: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          canal: string
          created_at?: string
          destino?: string | null
          enviado_em?: string | null
          id?: string
          reembolso_id: string
          tentativas?: number
          ultimo_erro?: string | null
          updated_at?: string
        }
        Update: {
          canal?: string
          created_at?: string
          destino?: string | null
          enviado_em?: string | null
          id?: string
          reembolso_id?: string
          tentativas?: number
          ultimo_erro?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reembolso_avisos_reembolso_id_fkey"
            columns: ["reembolso_id"]
            isOneToOne: false
            referencedRelation: "reembolsos"
            referencedColumns: ["id"]
          },
        ]
      }
      reembolso_ingressos: {
        Row: {
          reembolso_id: string
          ticket_id: string
          valor_ingresso: number
          valor_taxa: number
        }
        ComputedFields: never
        Insert: {
          reembolso_id: string
          ticket_id: string
          valor_ingresso?: number
          valor_taxa?: number
        }
        Update: {
          reembolso_id?: string
          ticket_id?: string
          valor_ingresso?: number
          valor_taxa?: number
        }
        Relationships: [
          {
            foreignKeyName: "reembolso_ingressos_reembolso_id_fkey"
            columns: ["reembolso_id"]
            isOneToOne: false
            referencedRelation: "reembolsos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reembolso_ingressos_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      reembolsos: {
        Row: {
          chave_pix: string | null
          comprovante_path: string | null
          created_at: string
          decidido_em: string | null
          decidido_por: string | null
          desistido_em: string | null
          devolve_taxa: boolean
          event_id: string
          forma: string
          id: string
          modo_cancelamento: string | null
          motivo: string | null
          motivo_recusa: string | null
          numero: number
          observacao_pagamento: string | null
          order_id: string
          pago_em: string | null
          pago_por: string | null
          pago_por_gestao: string | null
          regra: NonNullable<Json>
          solicitado_em: string
          status: string
          tipo_chave_pix: string | null
          updated_at: string
          user_id: string
          valor_a_devolver: number
          valor_ingressos: number
          valor_taxa: number
        }
        ComputedFields: never
        Insert: {
          chave_pix?: string | null
          comprovante_path?: string | null
          created_at?: string
          decidido_em?: string | null
          decidido_por?: string | null
          desistido_em?: string | null
          devolve_taxa?: boolean
          event_id: string
          forma: string
          id?: string
          modo_cancelamento?: string | null
          motivo?: string | null
          motivo_recusa?: string | null
          numero?: number
          observacao_pagamento?: string | null
          order_id: string
          pago_em?: string | null
          pago_por?: string | null
          pago_por_gestao?: string | null
          regra?: NonNullable<Json>
          solicitado_em?: string
          status?: string
          tipo_chave_pix?: string | null
          updated_at?: string
          user_id: string
          valor_a_devolver: number
          valor_ingressos: number
          valor_taxa?: number
        }
        Update: {
          chave_pix?: string | null
          comprovante_path?: string | null
          created_at?: string
          decidido_em?: string | null
          decidido_por?: string | null
          desistido_em?: string | null
          devolve_taxa?: boolean
          event_id?: string
          forma?: string
          id?: string
          modo_cancelamento?: string | null
          motivo?: string | null
          motivo_recusa?: string | null
          numero?: number
          observacao_pagamento?: string | null
          order_id?: string
          pago_em?: string | null
          pago_por?: string | null
          pago_por_gestao?: string | null
          regra?: NonNullable<Json>
          solicitado_em?: string
          status?: string
          tipo_chave_pix?: string | null
          updated_at?: string
          user_id?: string
          valor_a_devolver?: number
          valor_ingressos?: number
          valor_taxa?: number
        }
        Relationships: [
          {
            foreignKeyName: "reembolsos_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reembolsos_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      relogio_alarmes: {
        Row: {
          created_at: string
          dados: NonNullable<Json>
          destino_whatsapp: string | null
          gestao_enviado_em: string | null
          id: string
          incidente_id: string
          relogio: string
          tentativas: number
          tipo: string
          ultima_tentativa_em: string | null
          ultimo_erro: string | null
          updated_at: string
          whatsapp_enviado_em: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dados?: NonNullable<Json>
          destino_whatsapp?: string | null
          gestao_enviado_em?: string | null
          id?: string
          incidente_id: string
          relogio: string
          tentativas?: number
          tipo: string
          ultima_tentativa_em?: string | null
          ultimo_erro?: string | null
          updated_at?: string
          whatsapp_enviado_em?: string | null
        }
        Update: {
          created_at?: string
          dados?: NonNullable<Json>
          destino_whatsapp?: string | null
          gestao_enviado_em?: string | null
          id?: string
          incidente_id?: string
          relogio?: string
          tentativas?: number
          tipo?: string
          ultima_tentativa_em?: string | null
          ultimo_erro?: string | null
          updated_at?: string
          whatsapp_enviado_em?: string | null
        }
        Relationships: []
      }
      relogio_vigia: {
        Row: {
          ativo: boolean
          horas_para_lembrete: number
          minutos_para_alarme: number
          relogio: string
          updated_at: string
          vigiando_desde: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          horas_para_lembrete?: number
          minutos_para_alarme?: number
          relogio: string
          updated_at?: string
          vigiando_desde?: string
        }
        Update: {
          ativo?: boolean
          horas_para_lembrete?: number
          minutos_para_alarme?: number
          relogio?: string
          updated_at?: string
          vigiando_desde?: string
        }
        Relationships: []
      }
      rende_mais_adesoes: {
        Row: {
          desligada_em: string | null
          desligada_motivo: string | null
          desligada_por: string | null
          event_id: string | null
          id: string
          liberada_em: string
          liberada_por: string
          motivo: string
          percentual: number
          producer_profile_id: string
          vale_ate: string | null
          vale_de: string | null
        }
        ComputedFields: never
        Insert: {
          desligada_em?: string | null
          desligada_motivo?: string | null
          desligada_por?: string | null
          event_id?: string | null
          id?: string
          liberada_em?: string
          liberada_por: string
          motivo: string
          percentual: number
          producer_profile_id: string
          vale_ate?: string | null
          vale_de?: string | null
        }
        Update: {
          desligada_em?: string | null
          desligada_motivo?: string | null
          desligada_por?: string | null
          event_id?: string | null
          id?: string
          liberada_em?: string
          liberada_por?: string
          motivo?: string
          percentual?: number
          producer_profile_id?: string
          vale_ate?: string | null
          vale_de?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rende_mais_adesoes_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rende_mais_adesoes_producer_profile_id_fkey"
            columns: ["producer_profile_id"]
            isOneToOne: false
            referencedRelation: "producer_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rende_mais_fim_do_evento: {
        Row: {
          atualizado_em: string
          event_id: string
          maior_fim: string
          primeira_data: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          event_id: string
          maior_fim: string
          primeira_data?: string | null
        }
        Update: {
          atualizado_em?: string
          event_id?: string
          maior_fim?: string
          primeira_data?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rende_mais_fim_do_evento_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      rende_mais_nos_repasses: {
        Row: {
          em: string
          event_id: string
          payout_id: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          em?: string
          event_id: string
          payout_id: string
          valor: number
        }
        Update: {
          em?: string
          event_id?: string
          payout_id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "rende_mais_nos_repasses_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rende_mais_nos_repasses_payout_id_fkey"
            columns: ["payout_id"]
            isOneToOne: true
            referencedRelation: "payouts"
            referencedColumns: ["id"]
          },
        ]
      }
      seat_types: {
        Row: {
          base_capacity: number
          base_price: number
          created_at: string
          default_color: string | null
          default_height: number
          default_width: number
          description: string | null
          extra_price: number
          icon: string | null
          id: string
          is_active: boolean
          max_capacity: number
          name: string
          producer_id: string
          shape: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_capacity: number
          base_price?: number
          created_at?: string
          default_color?: string | null
          default_height?: number
          default_width?: number
          description?: string | null
          extra_price?: number
          icon?: string | null
          id?: string
          is_active?: boolean
          max_capacity: number
          name: string
          producer_id: string
          shape?: string
          updated_at?: string
        }
        Update: {
          base_capacity?: number
          base_price?: number
          created_at?: string
          default_color?: string | null
          default_height?: number
          default_width?: number
          description?: string | null
          extra_price?: number
          icon?: string | null
          id?: string
          is_active?: boolean
          max_capacity?: number
          name?: string
          producer_id?: string
          shape?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "seat_types_producer_id_fkey"
            columns: ["producer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      system_health_snapshots: {
        Row: {
          captured_at: string
          duration_ms: number | null
          id: string
          metrics: NonNullable<Json>
          overall_severity: string
        }
        ComputedFields: never
        Insert: {
          captured_at?: string
          duration_ms?: number | null
          id?: string
          metrics?: NonNullable<Json>
          overall_severity: string
        }
        Update: {
          captured_at?: string
          duration_ms?: number | null
          id?: string
          metrics?: NonNullable<Json>
          overall_severity?: string
        }
        Relationships: []
      }
      table_maps: {
        Row: {
          background_color: string | null
          background_image_url: string | null
          canvas_height: number
          canvas_width: number
          created_at: string
          id: string
          is_active: boolean
          name: string
          orientation: string
          updated_at: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          background_color?: string | null
          background_image_url?: string | null
          canvas_height?: number
          canvas_width?: number
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          orientation?: string
          updated_at?: string
          venue_id: string
        }
        Update: {
          background_color?: string | null
          background_image_url?: string | null
          canvas_height?: number
          canvas_width?: number
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          orientation?: string
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "table_maps_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_transfers: {
        Row: {
          accepted_at: string | null
          accepted_by_user_id: string | null
          aviso_enviado_em: string | null
          cancelled_at: string | null
          created_at: string
          event_id: string
          expires_at: string
          from_holder_name: string | null
          from_user_id: string | null
          id: string
          origem: string | null
          status: string
          ticket_id: string
          to_cpf: string
          to_email: string | null
          to_name: string | null
          to_phone: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by_user_id?: string | null
          aviso_enviado_em?: string | null
          cancelled_at?: string | null
          created_at?: string
          event_id: string
          expires_at: string
          from_holder_name?: string | null
          from_user_id?: string | null
          id?: string
          origem?: string | null
          status?: string
          ticket_id: string
          to_cpf: string
          to_email?: string | null
          to_name?: string | null
          to_phone?: string | null
          token: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by_user_id?: string | null
          aviso_enviado_em?: string | null
          cancelled_at?: string | null
          created_at?: string
          event_id?: string
          expires_at?: string
          from_holder_name?: string | null
          from_user_id?: string | null
          id?: string
          origem?: string | null
          status?: string
          ticket_id?: string
          to_cpf?: string
          to_email?: string | null
          to_name?: string | null
          to_phone?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_transfers_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ticket_transfers_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      tickets: {
        Row: {
          abada_redeemed_at: string | null
          abada_redeemed_by: string | null
          created_at: string
          event_id: string
          event_seat_id: string | null
          holder_cpf: string | null
          holder_email: string | null
          holder_name: string
          holder_phone: string | null
          id: string
          lot_id: string | null
          order_id: string
          seat_label: string | null
          status: string
          ticket_code: string
          user_id: string | null
          validated_at: string | null
        }
        ComputedFields: never
        Insert: {
          abada_redeemed_at?: string | null
          abada_redeemed_by?: string | null
          created_at?: string
          event_id: string
          event_seat_id?: string | null
          holder_cpf?: string | null
          holder_email?: string | null
          holder_name: string
          holder_phone?: string | null
          id?: string
          lot_id?: string | null
          order_id: string
          seat_label?: string | null
          status?: string
          ticket_code?: string
          user_id?: string | null
          validated_at?: string | null
        }
        Update: {
          abada_redeemed_at?: string | null
          abada_redeemed_by?: string | null
          created_at?: string
          event_id?: string
          event_seat_id?: string | null
          holder_cpf?: string | null
          holder_email?: string | null
          holder_name?: string
          holder_phone?: string | null
          id?: string
          lot_id?: string | null
          order_id?: string
          seat_label?: string | null
          status?: string
          ticket_code?: string
          user_id?: string | null
          validated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tickets_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tickets_event_seat_id_fkey"
            columns: ["event_seat_id"]
            isOneToOne: false
            referencedRelation: "event_seats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tickets_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "event_lots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tickets_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      travas_de_saque: {
        Row: {
          motivo: string
          producer_profile_id: string
          travado_em: string
        }
        ComputedFields: never
        Insert: {
          motivo: string
          producer_profile_id: string
          travado_em?: string
        }
        Update: {
          motivo?: string
          producer_profile_id?: string
          travado_em?: string
        }
        Relationships: [
          {
            foreignKeyName: "travas_de_saque_producer_profile_id_fkey"
            columns: ["producer_profile_id"]
            isOneToOne: true
            referencedRelation: "producer_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      venue_seats: {
        Row: {
          code: string
          created_at: string
          custom_base_capacity: number | null
          custom_base_price: number | null
          custom_extra_price: number | null
          custom_max_capacity: number | null
          height: number | null
          id: string
          is_active: boolean
          label: string | null
          radius: number | null
          rotation: number
          seat_type_id: string
          table_map_id: string | null
          updated_at: string
          venue_id: string
          width: number | null
          x: number
          y: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          custom_base_capacity?: number | null
          custom_base_price?: number | null
          custom_extra_price?: number | null
          custom_max_capacity?: number | null
          height?: number | null
          id?: string
          is_active?: boolean
          label?: string | null
          radius?: number | null
          rotation?: number
          seat_type_id: string
          table_map_id?: string | null
          updated_at?: string
          venue_id: string
          width?: number | null
          x?: number
          y?: number
        }
        Update: {
          code?: string
          created_at?: string
          custom_base_capacity?: number | null
          custom_base_price?: number | null
          custom_extra_price?: number | null
          custom_max_capacity?: number | null
          height?: number | null
          id?: string
          is_active?: boolean
          label?: string | null
          radius?: number | null
          rotation?: number
          seat_type_id?: string
          table_map_id?: string | null
          updated_at?: string
          venue_id?: string
          width?: number | null
          x?: number
          y?: number
        }
        Relationships: [
          {
            foreignKeyName: "fk_venue_seats_table_map"
            columns: ["table_map_id"]
            isOneToOne: false
            referencedRelation: "table_maps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_seats_seat_type_id_fkey"
            columns: ["seat_type_id"]
            isOneToOne: false
            referencedRelation: "seat_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_seats_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      venues: {
        Row: {
          address: string | null
          capacity: number | null
          city: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          notes: string | null
          producer_id: string
          state: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          capacity?: number | null
          city?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          producer_id: string
          state?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          capacity?: number | null
          city?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          producer_id?: string
          state?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "venues_producer_id_fkey"
            columns: ["producer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vigia_da_gestao: {
        Row: {
          alvo: string
          ativo: boolean
          confirmar_min: number
          desde: string | null
          detalhe: string | null
          estado: string
          lembrete_horas: number
          motivo: string | null
          parado_min: number
          pedido_em: string | null
          pedido_id: number | null
          pulso_url: string
          ultimo_aviso_em: string | null
          ultimo_ok: string | null
          ultimo_teste: string | null
          updated_at: string
          vigiando_desde: string
        }
        ComputedFields: never
        Insert: {
          alvo?: string
          ativo?: boolean
          confirmar_min?: number
          desde?: string | null
          detalhe?: string | null
          estado?: string
          lembrete_horas?: number
          motivo?: string | null
          parado_min?: number
          pedido_em?: string | null
          pedido_id?: number | null
          pulso_url?: string
          ultimo_aviso_em?: string | null
          ultimo_ok?: string | null
          ultimo_teste?: string | null
          updated_at?: string
          vigiando_desde?: string
        }
        Update: {
          alvo?: string
          ativo?: boolean
          confirmar_min?: number
          desde?: string | null
          detalhe?: string | null
          estado?: string
          lembrete_horas?: number
          motivo?: string | null
          parado_min?: number
          pedido_em?: string | null
          pedido_id?: number | null
          pulso_url?: string
          ultimo_aviso_em?: string | null
          ultimo_ok?: string | null
          ultimo_teste?: string | null
          updated_at?: string
          vigiando_desde?: string
        }
        Relationships: []
      }
      vigia_da_gestao_avisos: {
        Row: {
          created_at: string
          destino_whatsapp: string | null
          enviado_em: string | null
          id: string
          pedido_id: number | null
          tentativas: number
          texto: string
          tipo: string
          ultimo_erro: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          destino_whatsapp?: string | null
          enviado_em?: string | null
          id?: string
          pedido_id?: number | null
          tentativas?: number
          texto: string
          tipo: string
          ultimo_erro?: string | null
        }
        Update: {
          created_at?: string
          destino_whatsapp?: string | null
          enviado_em?: string | null
          id?: string
          pedido_id?: number | null
          tentativas?: number
          texto?: string
          tipo?: string
          ultimo_erro?: string | null
        }
        Relationships: []
      }
      vigia_do_email: {
        Row: {
          alvo: string
          ativo: boolean
          avisou_recusa: boolean
          calma_min: number
          desde: string | null
          estado: string
          janela_falha_min: number
          lembrete_horas: number
          motivo: string | null
          retrato: Json | null
          travadas_min: number
          travadas_pct: number
          ultima_presa_avisada_em: string | null
          ultima_rodada_em: string | null
          ultimo_aviso_em: string | null
          ultimo_problema_em: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alvo?: string
          ativo?: boolean
          avisou_recusa?: boolean
          calma_min?: number
          desde?: string | null
          estado?: string
          janela_falha_min?: number
          lembrete_horas?: number
          motivo?: string | null
          retrato?: Json | null
          travadas_min?: number
          travadas_pct?: number
          ultima_presa_avisada_em?: string | null
          ultima_rodada_em?: string | null
          ultimo_aviso_em?: string | null
          ultimo_problema_em?: string | null
          updated_at?: string
        }
        Update: {
          alvo?: string
          ativo?: boolean
          avisou_recusa?: boolean
          calma_min?: number
          desde?: string | null
          estado?: string
          janela_falha_min?: number
          lembrete_horas?: number
          motivo?: string | null
          retrato?: Json | null
          travadas_min?: number
          travadas_pct?: number
          ultima_presa_avisada_em?: string | null
          ultima_rodada_em?: string | null
          ultimo_aviso_em?: string | null
          ultimo_problema_em?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      vigia_do_email_avisos: {
        Row: {
          created_at: string
          destino_whatsapp: string | null
          enviado_em: string | null
          id: string
          pedido_id: number | null
          tentativas: number
          texto: string
          tipo: string
          ultimo_erro: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          destino_whatsapp?: string | null
          enviado_em?: string | null
          id?: string
          pedido_id?: number | null
          tentativas?: number
          texto: string
          tipo: string
          ultimo_erro?: string | null
        }
        Update: {
          created_at?: string
          destino_whatsapp?: string | null
          enviado_em?: string | null
          id?: string
          pedido_id?: number | null
          tentativas?: number
          texto?: string
          tipo?: string
          ultimo_erro?: string | null
        }
        Relationships: []
      }
      vigia_estornos_conferencias: {
        Row: {
          achado: string | null
          achado_em: string | null
          conferido_em: string | null
          do_resumo: boolean
          estorno_da_casa: boolean
          falhas: number
          falhou_em: string | null
          marcado_em: string | null
          order_id: string
          primeira_em: string
          ultimo_erro: string | null
          ultimo_status: string | null
          vezes: number
        }
        ComputedFields: never
        Insert: {
          achado?: string | null
          achado_em?: string | null
          conferido_em?: string | null
          do_resumo?: boolean
          estorno_da_casa?: boolean
          falhas?: number
          falhou_em?: string | null
          marcado_em?: string | null
          order_id: string
          primeira_em?: string
          ultimo_erro?: string | null
          ultimo_status?: string | null
          vezes?: number
        }
        Update: {
          achado?: string | null
          achado_em?: string | null
          conferido_em?: string | null
          do_resumo?: boolean
          estorno_da_casa?: boolean
          falhas?: number
          falhou_em?: string | null
          marcado_em?: string | null
          order_id?: string
          primeira_em?: string
          ultimo_erro?: string | null
          ultimo_status?: string | null
          vezes?: number
        }
        Relationships: []
      }
      vigia_estornos_estado: {
        Row: {
          id: number
          inicio: string
          resumo_enviado_em: string | null
        }
        ComputedFields: never
        Insert: {
          id?: number
          inicio?: string
          resumo_enviado_em?: string | null
        }
        Update: {
          id?: number
          inicio?: string
          resumo_enviado_em?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _abertura_instante: {
        Args: { _data: string; _hora: string; _padrao: string }
        Returns: string
      }
      _aluno_convites_em_uso: {
        Args: { _aluno_id: string; _menos_token?: string }
        Returns: number
      }
      _conferir_pin: { Args: { _pin: string; _user_id: string }; Returns: Json }
      _convite_ingressos: { Args: { _convidado_id: string }; Returns: Json }
      _convite_qr: {
        Args: { _codigo_entrada: string; _ingressos: Json }
        Returns: string
      }
      _eh_a_casa: { Args: Record<PropertyKey, never>; Returns: boolean }
      _evento_acabou: {
        Args: { _em?: string; _event_id: string }
        Returns: boolean
      }
      _fim_do_evento: { Args: { _event_id: string }; Returns: string }
      _pedido_so_da_casa: { Args: { _order_id: string }; Returns: boolean }
      _pin_email_da_conta: { Args: { _user_id: string }; Returns: string }
      _rende_mais_pela_regra: {
        Args: { _ate?: string; _event_id: string }
        Returns: number
      }
      _rende_mais_sobre: {
        Args: { _base: number; _percentual: number }
        Returns: number
      }
      _situacao_do_link_de_venda: {
        Args: {
          _link: Omit<
            Database["public"]["Tables"]["links_de_venda"]["Row"],
            Database["public"]["Tables"]["links_de_venda"]["ComputedFields"]
          >
        }
        Returns: string
      }
      abertura_criar_rascunho: {
        Args: { _abertura_id: string; _producer_profile_id?: string }
        Returns: string
      }
      abertura_enviar: { Args: { _token: string }; Returns: undefined }
      abertura_ler: { Args: { _token: string }; Returns: Json }
      abertura_salvar: {
        Args: {
          _etapa: number
          _pendencias: Json
          _respostas: Json
          _token: string
        }
        Returns: undefined
      }
      abertura_token_valido: { Args: { _token: string }; Returns: boolean }
      aceitar_transferencia_ingresso: {
        Args: {
          _cpf_informado: string
          _email: string
          _nome: string
          _novo_user_id: string
          _telefone: string
          _token: string
        }
        Returns: Json
      }
      admin_attach_payout_receipt: {
        Args: { p_path: string; p_payout_id: string }
        Returns: Json
      }
      admin_cancelar_link_de_venda: {
        Args: { _link_id: string }
        Returns: Json
      }
      admin_corrigir_cpf: {
        Args: { _cpf: string; _motivo: string; _user_id: string }
        Returns: Json
      }
      admin_criar_link_de_venda: {
        Args: { _event_id: string; _itens: Json; _nota?: string }
        Returns: Json
      }
      admin_links_de_venda: { Args: { _event_id: string }; Returns: Json }
      admin_list_payouts: {
        Args: { p_status?: string }
        Returns: {
          bank_account_snapshot: Json
          evento: string
          id: string
          net_amount: number
          paid_at: string
          period_start: string
          produtor: string
          receipt_url: string
          status: string
        }[]
      }
      admin_mark_payout_paid: { Args: { p_payout_id: string }; Returns: Json }
      admin_platform_net: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_reembolso_anexar_comprovante: {
        Args: { p_path: string; p_reembolso_id: string }
        Returns: Json
      }
      admin_reembolso_aprovar: {
        Args: { p_reembolso_id: string }
        Returns: Json
      }
      admin_reembolso_marcar_pago: {
        Args: { p_observacao?: string; p_reembolso_id: string }
        Returns: Json
      }
      admin_reembolso_recusar: {
        Args: { p_motivo: string; p_reembolso_id: string }
        Returns: Json
      }
      admin_reembolsos_listar: { Args: { p_status?: string }; Returns: Json }
      admin_sales_timeseries: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_set_event_fee: {
        Args: {
          p_card_fixed: number
          p_card_percent: number
          p_event_id: string
          p_pix_fixed: number
          p_pix_percent: number
        }
        Returns: Json
      }
      admin_zerar_pin: {
        Args: { _motivo?: string; _user_id: string }
        Returns: Json
      }
      aluno_conferir: {
        Args: { _cpf: string; _event_id: string; _nascimento?: string }
        Returns: Json
      }
      aluno_pelo_passe: { Args: { _passe: string }; Returns: Json }
      anonimizar_lista_de_alunos: {
        Args: { _antes_da_data?: boolean; _lista_id: string }
        Returns: Json
      }
      apontar_convidado_ingresso: {
        Args: {
          _ticket_id: string
          _to_cpf: string
          _to_email: string
          _to_nome: string
          _to_phone: string
          _token: string
          _user_id: string
        }
        Returns: Json
      }
      aporte_descontado_do_evento: {
        Args: { _ate?: string; _event_id: string }
        Returns: number
      }
      aporte_saldo_da_produtora: {
        Args: { _dia?: string; _producer_profile_id: string }
        Returns: number
      }
      aporte_situacao: {
        Args: { _aporte_id: string; _dia?: string }
        Returns: {
          dias: number
          juros_correndo: number
          juros_pendentes: number
          principal: number
          saldo: number
          ultimo_dia: string
        }[]
      }
      apply_order_approved: {
        Args: { _mp_payment_id: string; _order_id: string }
        Returns: Json
      }
      base_de_repasse: { Args: { _event_id: string }; Returns: number }
      buscar_contas_por_identificador: {
        Args: { _tipo: string; _valor: string }
        Returns: {
          criado_em: string
          email: string
          nome_completo: string
          papeis: string
          user_id: string
          whatsapp: string
        }[]
      }
      buscar_cupom: {
        Args: { p_codigo: string; p_event_id: string }
        Returns: {
          code: string
          created_at: string
          discount_type: string
          discount_value: number
          event_id: string
          id: string
          is_active: boolean
          max_uses: number | null
          updated_at: string
          uses_count: number
          valid_until: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "event_coupons"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      calcular_repasse: {
        Args: {
          _brand_group?: string
          _face_cents: number
          _fee_ppm?: number
          _installments: number
          _mode: string
        }
        Returns: {
          credit_cents: number
          credit_ppm: number
          fee_cents: number
          repasse_cents: number
        }[]
      }
      cancel_manual_order: {
        Args: { _actor: string; _order_id: string; _reason: string }
        Returns: Json
      }
      cancel_paid_order: {
        Args: { _order_id: string; _reason?: string; _target_status: string }
        Returns: Json
      }
      cancelar_transferencia_ingresso: {
        Args: { _transfer_id: string; _user_id: string }
        Returns: Json
      }
      cartao_a_vista_cents: { Args: { _base_cents: number }; Returns: number }
      casa_cancelar_aporte: {
        Args: { _aporte_id: string; _motivo: string; _quem: string }
        Returns: Json
      }
      casa_corrigir_fim_do_evento: {
        Args: {
          _event_id: string
          _fim: string
          _motivo: string
          _quem: string
        }
        Returns: Json
      }
      casa_desligar_rende_mais: {
        Args: { _adesao_id: string; _motivo: string; _quem: string }
        Returns: Json
      }
      casa_destravar_saque: {
        Args: { _motivo: string; _producer_profile_id: string }
        Returns: Json
      }
      casa_liberar_rende_mais: {
        Args: {
          _event_id?: string
          _motivo: string
          _percentual: number
          _producer_profile_id: string
          _quem: string
          _vale_ate?: string
          _vale_de?: string
        }
        Returns: Json
      }
      casa_pedir_repasse: {
        Args: { _event_id: string; _motivo: string; _valor: number }
        Returns: Json
      }
      casa_registrar_aporte: {
        Args: {
          _concedido_em: string
          _event_id?: string
          _nota?: string
          _producer_profile_id: string
          _quem: string
          _taxa_mensal?: number
          _valor: number
        }
        Returns: Json
      }
      casa_travar_saque: {
        Args: { _motivo: string; _producer_profile_id: string }
        Returns: Json
      }
      check_rate_limit: {
        Args: {
          _block_seconds: number
          _bucket: string
          _max: number
          _window_seconds: number
        }
        Returns: {
          allowed: boolean
          retry_after_seconds: number
        }[]
      }
      checkin_rostos_a_preparar: {
        Args: { _limite?: number; _modelo: string }
        Returns: {
          pendentes: number
          photo_path: string
          profile_id: string
        }[]
      }
      checkin_rostos_candidatos: {
        Args: { _event_id?: string; _modelo: string }
        Returns: {
          cpf: string
          descritor: number[]
          nome: string
          photo_path: string
          profile_id: string
        }[]
      }
      claim_my_anonymous_likes: {
        Args: { _anonymous_id: string }
        Returns: number
      }
      claim_my_orphan_orders: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      conferir_codigo_de_acesso: {
        Args: { _desafio: string; _hash: string; _ip: string }
        Returns: Json
      }
      conferir_meu_pin: { Args: { _pin: string }; Returns: Json }
      confirm_lot_sale: {
        Args: { _lot_id: string; _qty: number }
        Returns: boolean
      }
      confirm_product_sale: {
        Args: { _qty: number; _stock_id: string }
        Returns: boolean
      }
      confirm_seats: {
        Args: { _event_id: string; _hold_token: string; _seat_ids: string[] }
        Returns: Json
      }
      confirmar_porta_atrasado: {
        Args: {
          _collaborator_id: string
          _order_id: string
          _payment_method: string
          _pos: Json
        }
        Returns: Json
      }
      conflitos_cpf_por_dia: {
        Args: { _cpf: string; _event_id: string; _itens: Json }
        Returns: {
          dia_label: string
          event_day_id: string
          motivo: string
        }[]
      }
      convite_confirmar: {
        Args: {
          _celular: string
          _dias?: string[]
          _email: string
          _lembrete_whatsapp?: boolean
          _nome: string
          _token: string
        }
        Returns: Json
      }
      convite_proximo_envio: {
        Args: { _ids?: string[]; _lista_id: string; _por?: string }
        Returns: Json
      }
      convite_recusar: { Args: { _token: string }; Returns: Json }
      convite_reservar_reenvio: {
        Args: { _convidado_id: string; _por?: string }
        Returns: Json
      }
      convite_ver: { Args: { _tocar?: boolean; _token: string }; Returns: Json }
      create_seat_order: {
        Args: {
          _customer_cpf: string
          _customer_email: string
          _customer_name: string
          _customer_phone: string
          _event_id: string
          _fee_fixed: number
          _fee_percent: number
          _hold_token: string
          _payment_method: string
          _seats: Json
          _user_id: string
          _window?: string
        }
        Returns: Json
      }
      cupom_normalizado: { Args: { p_codigo: string }; Returns: string }
      decrement_sold_quantity_legacy: {
        Args: { _lot_id: string; _qty: number }
        Returns: boolean
      }
      definir_meu_cpf: { Args: { _cpf: string }; Returns: Json }
      definir_meu_pin: {
        Args: { _pin_atual?: string; _pin_novo: string }
        Returns: Json
      }
      dias_ocupados_por_cpf: {
        Args: { _cpf: string; _event_id: string }
        Returns: {
          event_day_id: string
        }[]
      }
      documento_valido: { Args: { _doc: string }; Returns: boolean }
      endereco_produtor_livre: {
        Args: { _producer_profile_id: string; _slug: string }
        Returns: string
      }
      entregas_whatsapp_reivindicar: {
        Args: { _limite?: number }
        Returns: {
          atualizado_em: string
          criado_em: string
          destino: string
          enviado_em: string | null
          id: string
          mensagens_enviadas: number
          order_id: string
          proximo_em: string
          status: string
          tentativas: number
          ultimo_erro: string | null
          user_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "entregas_whatsapp"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      envio_de_email_saude: { Args: { _agora?: string }; Returns: Json }
      event_product_faltas: {
        Args: {
          _event_product_id: string
          _fulfillment: string
          _price: number
          _product_id: string
        }
        Returns: string[]
      }
      event_product_pendencias: {
        Args: { _event_product_id: string }
        Returns: string[]
      }
      evento_lista_info: { Args: { _event_id: string }; Returns: Json }
      expirar_transferencias_vencidas: {
        Args: { _ticket_id?: string }
        Returns: number
      }
      flag_order_paid_no_delivery: {
        Args: {
          _mp_payment_id: string
          _order_id: string
          _order_status: string
          _transaction_amount: number
        }
        Returns: boolean
      }
      gerar_codigo_retirada: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      gerar_slug_produtor: {
        Args: { _id: string; _nome: string }
        Returns: string
      }
      gestao_payout_dar_baixa: {
        Args: {
          p_comprovante_path: string
          p_motivo?: string
          p_payout_id: string
          p_quem: string
        }
        Returns: Json
      }
      gestao_reembolso_dar_baixa: {
        Args: {
          p_comprovante_path: string
          p_observacao?: string
          p_quem: string
          p_reembolso_id: string
        }
        Returns: Json
      }
      gestao_repasse_extrato: { Args: { p_payout_id: string }; Returns: Json }
      gestao_repasse_pedidos: { Args: { p_payout_id: string }; Returns: Json }
      gestao_repasses: { Args: { p_status?: string }; Returns: Json }
      get_camarote_wristbands: {
        Args: { _event_id: string }
        Returns: {
          code: string
          comprador: string
          comprador_email: string
          comprador_telefone: string
          delivered_at: string
          delivered_to: string
          label: string
          noites: number
          order_id: string
          pago_em: string
          pessoas: number
          printed_at: string
          quantidade: number
          seat_id: string
          seat_type_name: string
          valor: number
        }[]
      }
      get_cron_health: { Args: Record<PropertyKey, never>; Returns: Json }
      get_cron_secret: { Args: Record<PropertyKey, never>; Returns: string }
      get_event_fee: {
        Args: { _event_id: string; _method: string }
        Returns: {
          fee_fixed: number
          fee_percent: number
        }[]
      }
      get_event_fees: {
        Args: { _event_id: string }
        Returns: {
          card_fixed: number
          card_percent: number
          pix_fixed: number
          pix_percent: number
        }[]
      }
      get_event_like_state: {
        Args: { _anonymous_id: string; _event_id: string }
        Returns: {
          like_count: number
          liked: boolean
        }[]
      }
      get_event_tables_management: {
        Args: { _event_id: string }
        Returns: {
          base_capacity: number
          base_price: number
          code: string
          color: string
          customer_email: string
          customer_name: string
          customer_phone: string
          event_id: string
          extra_price: number
          height: number
          hold_expires_at: string
          id: string
          label: string
          manual_close_reason: string
          manual_holder_name: string
          manual_holder_notes: string
          manual_holder_phone: string
          manually_closed_at: string
          max_capacity: number
          order_id: string
          order_paid_at: string
          order_total: number
          radius: number
          rotation: number
          seat_type_name: string
          seats_sold: number
          shape: string
          sold_order_id: string
          status: string
          width: number
          x: number
          y: number
        }[]
      }
      get_event_tracking: {
        Args: { _event_id: string }
        Returns: {
          meta_pixel_id: string
          tracking_enabled: boolean
        }[]
      }
      has_manage_team: { Args: { _user_id: string }; Returns: boolean }
      has_meta_capi_token: {
        Args: { _producer_profile_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_section: {
        Args: { _section: string; _user_id: string }
        Returns: boolean
      }
      hold_seats: {
        Args: { _event_id: string; _seat_ids: string[]; _window?: string }
        Returns: Json
      }
      hold_seats_aluno: {
        Args: { _event_id: string; _passe: string; _seat_ids: string[] }
        Returns: Json
      }
      iniciar_transferencia_ingresso: {
        Args: {
          _ticket_id: string
          _to_cpf: string
          _to_email: string
          _to_phone: string
          _token: string
          _user_id: string
        }
        Returns: Json
      }
      is_event_checkin_open: {
        Args: { _event_id: string }
        Returns: {
          ends_at: string
          is_open: boolean
          reason: string
          starts_at: string
        }[]
      }
      is_producer_admin: {
        Args: { _producer_profile_id: string; _user_id: string }
        Returns: boolean
      }
      is_producer_member: {
        Args: { _producer_profile_id: string; _user_id: string }
        Returns: boolean
      }
      json_ou_nulo: { Args: { _texto: string }; Returns: Json }
      ler_segredo: { Args: { _nome: string }; Returns: string }
      lgpd_retention_sweep: { Args: Record<PropertyKey, never>; Returns: Json }
      link_de_venda_ver: { Args: { _token: string }; Returns: Json }
      link_e_de_pagina: { Args: { _slug: string }; Returns: boolean }
      lista_pela_pagina: { Args: { _slug: string }; Returns: Json }
      loja_habilitada: { Args: Record<PropertyKey, never>; Returns: boolean }
      lookup_customer_by_cpf: {
        Args: { _cpf: string; _event_id: string }
        Returns: {
          email: string
          email_mascarado: string
          name: string
          nome_mascarado: string
          source: string
          whatsapp: string
        }[]
      }
      lot_sales_counts: {
        Args: { p_event_ids: string[] }
        Returns: {
          cortesias: number
          event_id: string
          lot_id: string
          vendidos: number
        }[]
      }
      marcar_pulseiras: {
        Args: { _acao: string; _retirado_por?: string; _seat_ids: string[] }
        Returns: number
      }
      meu_pin: { Args: Record<PropertyKey, never>; Returns: Json }
      meu_rende_mais_e_aporte: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      meus_ingressos_transferidos: {
        Args: Record<PropertyKey, never>
        Returns: {
          event_city: string
          event_date: string
          event_id: string
          event_image: string
          event_time: string
          event_title: string
          event_venue: string
          lot_name: string
          para_cpf_final: string
          seat_label: string
          ticket_id: string
          transferido_em: string
        }[]
      }
      minhas_pendencias_de_repasse: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      normalizar_whatsapp: { Args: { _raw: string }; Returns: string }
      opcoes_parcelamento: {
        Args: {
          _absorve?: boolean
          _face_cents: number
          _max_parcelas?: number
        }
        Returns: {
          acrescimo_cents: number
          parcela_cents: number
          parcelas: number
          taxa_pct: number
          total_cents: number
        }[]
      }
      order_producer_value: {
        Args: {
          o: Omit<
            Database["public"]["Tables"]["orders"]["Row"],
            Database["public"]["Tables"]["orders"]["ComputedFields"]
          >
        }
        Returns: number
      }
      order_producer_value_bruto: {
        Args: {
          o: Omit<
            Database["public"]["Tables"]["orders"]["Row"],
            Database["public"]["Tables"]["orders"]["ComputedFields"]
          >
        }
        Returns: number
      }
      order_products_confirmar: { Args: { _order_id: string }; Returns: number }
      order_products_devolver: { Args: { _order_id: string }; Returns: number }
      order_products_liberar: { Args: { _order_id: string }; Returns: number }
      painel_evento_ingressos: {
        Args: { _busca?: string; _event_id: string; _situacao?: string }
        Returns: {
          abada_redeemed_at: string | null
          abada_redeemed_by: string | null
          created_at: string
          event_id: string
          event_seat_id: string | null
          holder_cpf: string | null
          holder_email: string | null
          holder_name: string
          holder_phone: string | null
          id: string
          lot_id: string | null
          order_id: string
          seat_label: string | null
          status: string
          ticket_code: string
          user_id: string | null
          validated_at: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "tickets"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      painel_evento_pedidos: {
        Args: { _busca?: string; _event_id: string; _situacao?: string }
        Returns: {
          collaborator_id: string | null
          coupon_id: string | null
          created_at: string
          customer_cpf: string | null
          customer_email: string
          customer_name: string
          customer_phone: string | null
          discount_amount: number
          event_id: string
          expires_at: string | null
          id: string
          link_de_venda_id: string | null
          manual_fee_applied: boolean
          manual_payment_method: string | null
          manual_payment_note: string | null
          manual_sold_by: string | null
          mp_payment_id: string | null
          mp_status_detail: string | null
          payment_method: string | null
          pos_authorization_code: string | null
          pos_card_brand: string | null
          pos_nsu: string | null
          pos_nsu_host: string | null
          pos_terminal_id: string | null
          provider_authorization_code: string | null
          provider_pix_code: string | null
          provider_transaction_id: string | null
          retirada_por_link: boolean
          review_flagged_at: string | null
          review_reason: Json | null
          review_status: string | null
          sale_origin: string
          service_fee_amount: number
          status: string
          total_amount: number
          updated_at: string
          user_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      painel_evento_totais: { Args: { _event_id: string }; Returns: Json }
      pendencias_de_repasse: {
        Args: { _producer_profile_id: string; _user_id: string }
        Returns: string[]
      }
      pix_falhas_seguidas: { Args: Record<PropertyKey, never>; Returns: Json }
      prepare_event_seats: { Args: { _event_id: string }; Returns: Json }
      producer_order_fee_split: {
        Args: { p_order_ids: string[] }
        Returns: {
          order_id: string
          taxa_embutida: number
        }[]
      }
      producer_order_values: {
        Args: { p_order_ids: string[] }
        Returns: {
          face_amount: number
          order_id: string
          producer_value: number
        }[]
      }
      produtor_do_evento: {
        Args: { _event_id: string }
        Returns: {
          brand_name: string
          email: string
          logo_url: string
          phone: string
        }[]
      }
      produtor_mudar_ingresso: {
        Args: { _acao: string; _ticket_id: string }
        Returns: Json
      }
      produtor_publico: {
        Args: { _slug: string }
        Returns: {
          brand_name: string
          id: string
          logo_url: string
          pagina_capa_url: string
          pagina_instagram: string
          pagina_sobre: string
          slug: string
        }[]
      }
      publish_event_with_snapshot: {
        Args: { _event_id: string }
        Returns: Json
      }
      quote_seat_total: {
        Args: {
          _event_id: string
          _fee_fixed: number
          _fee_percent: number
          _hold_token: string
          _seats: Json
          _user_id: string
        }
        Returns: Json
      }
      radar_pagamentos: {
        Args: { _event_id?: string }
        Returns: {
          indicador: string
          observacao: string
          valor: string
        }[]
      }
      redefinir_pin_por_recuperacao: {
        Args: { _pin_novo: string; _user_id: string }
        Returns: Json
      }
      reembolso_desistir: { Args: { _reembolso_id: string }; Returns: Json }
      reembolso_motivo_do_ingresso: {
        Args: { _dono: string; _ticket_id: string }
        Returns: string
      }
      reembolso_regra: {
        Args: { _agora?: string; _order_id: string }
        Returns: Json
      }
      reembolso_simular: { Args: { _order_id: string }; Returns: Json }
      reembolso_solicitar: {
        Args: {
          _chave_pix?: string
          _motivo?: string
          _order_id: string
          _ticket_ids: string[]
          _tipo_chave_pix?: string
        }
        Returns: Json
      }
      reembolso_valores: {
        Args: { _order_id: string }
        Returns: {
          ticket_id: string
          valor_ingresso: number
          valor_taxa: number
        }[]
      }
      reembolsos_esperando: {
        Args: Record<PropertyKey, never>
        Returns: {
          avisado_em: string
          comprador: string
          data_do_evento: string
          evento: string
          forma: string
          numero: number
          pedido_em: string
          reembolso_id: string
          situacao: string
          valor: number
        }[]
      }
      registrar_aceite: {
        Args: {
          _contexto: string
          _ip?: unknown
          _navegador?: string
          _pedido_id?: string
          _usuario_id: string
          _versoes: Json
        }
        Returns: number
      }
      registrar_conferencia_de_documento: {
        Args: { _documento: string }
        Returns: string
      }
      registrar_convite_facial: {
        Args: { p_evento: string; p_origem?: string }
        Returns: undefined
      }
      registrar_meu_aceite: {
        Args: { _contexto: string; _pedido_id?: string; _versoes: Json }
        Returns: number
      }
      release_lot_quantity: {
        Args: { _lot_id: string; _qty: number }
        Returns: boolean
      }
      release_product_quantity: {
        Args: { _qty: number; _stock_id: string }
        Returns: boolean
      }
      release_seats: {
        Args: { _event_id: string; _hold_token: string }
        Returns: Json
      }
      release_seats_admin: {
        Args: { _event_id: string; _hold_token: string; _user_id: string }
        Returns: Json
      }
      release_seats_for_order: { Args: { _order_id: string }; Returns: number }
      relogio_do_pix_saude: { Args: { p_minutos?: number }; Returns: Json }
      rende_mais_acumulado: {
        Args: { _ate?: string; _event_id: string }
        Returns: number
      }
      rende_mais_do_evento: {
        Args: { _ate?: string; _event_id: string }
        Returns: number
      }
      rende_mais_percentual: {
        Args: { _em?: string; _event_id: string }
        Returns: number
      }
      rende_mais_segurado: {
        Args: { _ate?: string; _event_id: string }
        Returns: number
      }
      repasses_esperando: {
        Args: Record<PropertyKey, never>
        Returns: {
          avisado_em: string
          data_do_evento: string
          evento: string
          payout_id: string
          pedido_em: string
          produtor: string
          valor: number
        }[]
      }
      request_payout: {
        Args: { p_event_id: string; p_user_id: string }
        Returns: Json
      }
      reserve_lot_quantity: {
        Args: { _lot_id: string; _qty: number }
        Returns: boolean
      }
      reserve_product_quantity: {
        Args: { _qty: number; _stock_id: string }
        Returns: boolean
      }
      resumo_repasse_do_evento: {
        Args: { _event_id: string }
        Returns: {
          aporte_descontado: number
          base: number
          disponivel: number
          ja_pago: number
          ja_pedido: number
          pedidos_pagos: number
          rende_mais: number
          rende_mais_percentual: number
          rende_mais_segurado: number
        }[]
      }
      retirar_produto: {
        Args: { _claim_code: string; _event_id: string }
        Returns: Json
      }
      salvar_documento_da_produtora: {
        Args: { _documento: string; _pin: string; _producer_profile_id: string }
        Returns: Json
      }
      salvar_minha_conta_de_repasse: {
        Args: { _conta: Json; _pin: string }
        Returns: Json
      }
      set_event_seat_terms: {
        Args: {
          _base_capacity: number
          _base_price: number
          _extra_price?: number
          _seat_id: string
        }
        Returns: Json
      }
      set_meta_capi_token: {
        Args: { _producer_profile_id: string; _token: string }
        Returns: undefined
      }
      slug_de_texto: { Args: { _texto: string }; Returns: string }
      slug_produtor_reservado: { Args: { _slug: string }; Returns: boolean }
      slugify: { Args: { _input: string }; Returns: string }
      sweep_expired_event_seat_holds: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      taxa_do_dinheiro: {
        Args: { _ate?: string; _event_id: string }
        Returns: number
      }
      taxa_do_dinheiro_do_pedido: {
        Args: {
          o: Omit<
            Database["public"]["Tables"]["orders"]["Row"],
            Database["public"]["Tables"]["orders"]["ComputedFields"]
          >
        }
        Returns: number
      }
      toggle_event_like: {
        Args: { _anonymous_id: string; _event_id: string }
        Returns: {
          like_count: number
          liked: boolean
        }[]
      }
      unaccent: { Args: { "": string }; Returns: string }
      unpublish_event: { Args: { _event_id: string }; Returns: Json }
      user_holds_ticket_for_event: {
        Args: { _event_id: string }
        Returns: boolean
      }
      vigia_email_texto: {
        Args: { _agora: string; _desde: string; _s: Json; _tipo: string }
        Returns: string
      }
      vigia_estornos_da_vez: {
        Args: { _dias_cartao: number; _dias_pix: number; _limite: number }
        Returns: {
          achado_anterior: string
          conferido_em: string
          created_at: string
          customer_name: string
          da_primeira_passada: boolean
          event_id: string
          evento: string
          id: string
          marcado_antes: boolean
          na_janela: number
          nunca_conferidos: number
          payment_method: string
          primeira_passada_falta: number
          provider_transaction_id: string
          status: string
          total_amount: number
          ultima_tentativa: string
          ultimo_status: string
        }[]
      }
      vigia_estornos_elegiveis: {
        Args: { _dias_cartao: number; _dias_pix: number }
        Returns: {
          achado_anterior: string
          conferido_em: string
          created_at: string
          customer_name: string
          da_primeira_passada: boolean
          event_id: string
          evento: string
          id: string
          marcado_antes: boolean
          payment_method: string
          provider_transaction_id: string
          status: string
          total_amount: number
          ultima_tentativa: string
          ultimo_status: string
        }[]
      }
      vigia_estornos_fechar_primeira_passada: {
        Args: { _dias_cartao: number; _dias_pix: number; _prazo?: string }
        Returns: Json
      }
      vigia_estornos_registrar: {
        Args: {
          _achado?: string
          _da_casa?: boolean
          _do_resumo?: boolean
          _marcou?: boolean
          _order_id: string
          _status: string
        }
        Returns: undefined
      }
      vigia_estornos_registrar_falha: {
        Args: { _motivo: string; _order_id: string }
        Returns: undefined
      }
      vigia_gestao_texto: {
        Args: {
          _agora: string
          _desde: string
          _detalhe: string
          _motivo: string
          _tipo: string
        }
        Returns: string
      }
      vigiar_envio_de_email: {
        Args: { _agora?: string; _teste?: boolean }
        Returns: Json
      }
      vigiar_gestao: { Args: { _agora?: string }; Returns: Json }
      vigiar_limpeza_lgpd: { Args: { _teste?: boolean }; Returns: Json }
      vigiar_relogio_do_pix: { Args: Record<PropertyKey, never>; Returns: Json }
    }
    Enums: {
      app_role: "cliente" | "produtor" | "admin"
      producer_member_role: "owner" | "admin" | "manager" | "checkin" | "viewer"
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
      app_role: ["cliente", "produtor", "admin"],
      producer_member_role: ["owner", "admin", "manager", "checkin", "viewer"],
    },
  },
} as const
