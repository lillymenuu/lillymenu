import "server-only";
import { detalheAssinatura } from "@/db/queries/assinatura";
import { getLandingConfig, lc, parseLines } from "@/db/queries/landingConfig";

export type AssinaturaStatus = "trial" | "ativa" | "suspensa" | "cancelada";

export type CobrancaPendente = {
  id: number;
  plano_id: number | null;
  valor: number;
  vencimento: string | null;
  status: string;
  comprovante_arquivo: string | null;
  comprovante_enviado_em: string | null;
  motivo_rejeicao: string | null;
};

export type PlanoResumo = {
  id: number;
  nome: string;
  valor: number;
};

/** Plano pago exibido no modal Trocar de plano, com os textos da vitrine (landing_config plano{N}_*). */
export type PlanoTroca = PlanoResumo & {
  descricao: string;
  badge: string;
  features: string[];
  /** Plano atual da loja. */
  atual: boolean;
  /** Upgrade self-service (valor maior que o atual); os demais passam pelo suporte. */
  upgrade: boolean;
};

export type Transacao = {
  id: number;
  valor: number;
  status: string;
  origem: "manual" | "mercadopago";
  vencimento: string | null;
  pago_em: string | null;
  criado_em: string;
};

export type AssinaturaDetalheResposta = {
  ok: true;
  assinatura: {
    id: number;
    status: AssinaturaStatus;
    trial_fim: string | null;
    ciclo_fim: string | null;
  };
  plano: PlanoResumo;
  assinatura_desde: string | null;
  loja_nome: string;
  cobranca_pendente: CobrancaPendente | null;
  planos_disponiveis: PlanoResumo[];
  planos_renovacao: PlanoResumo[];
  planos_troca: PlanoTroca[];
  perfil_cobranca: { cpf: string; telefone: string };
  saas: { pix_chave: string; pix_nome: string; whatsapp_numero: string };
};

export async function getAssinaturaDetalhe(lojaId: number): Promise<AssinaturaDetalheResposta> {
  const [d, landing] = await Promise.all([detalheAssinatura(lojaId), getLandingConfig().catch(() => ({}) as Record<string, string>)]);
  const idsUpgrade = new Set(d.planosDisponiveis.map((p) => p.id));
  return {
    ok: true,
    assinatura: { id: d.assinatura.id, status: d.assinatura.status as AssinaturaStatus, trial_fim: d.assinatura.trialFim, ciclo_fim: d.assinatura.cicloFim },
    plano: d.plano,
    assinatura_desde: d.assinaturaDesde,
    loja_nome: d.lojaNome,
    cobranca_pendente: d.cobrancaPendente
      ? {
          id: d.cobrancaPendente.id,
          plano_id: d.cobrancaPendente.planoId,
          valor: d.cobrancaPendente.valor,
          vencimento: d.cobrancaPendente.vencimento,
          status: d.cobrancaPendente.status,
          comprovante_arquivo: d.cobrancaPendente.comprovanteArquivo,
          comprovante_enviado_em: d.cobrancaPendente.comprovanteEnviadoEm,
          motivo_rejeicao: d.cobrancaPendente.motivoRejeicao,
        }
      : null,
    planos_disponiveis: d.planosDisponiveis,
    planos_renovacao: d.planosRenovacao.map((p) => ({ id: p.id, nome: p.nome, valor: Number(p.valor) })),
    planos_troca: d.planosRenovacao.map((p) => {
      const slug = p.landingSlug ?? "";
      return {
        id: p.id,
        nome: p.nome,
        valor: Number(p.valor),
        descricao: slug ? lc(landing, `${slug}_descricao`) : "",
        badge: slug ? lc(landing, `${slug}_badge`) : "",
        features: slug ? parseLines(landing[`${slug}_features`]) : [],
        atual: p.id === d.plano.id,
        upgrade: idsUpgrade.has(p.id),
      };
    }),
    perfil_cobranca: d.perfilCobranca,
    saas: { pix_chave: d.saas.pixChave, pix_nome: d.saas.pixNome, whatsapp_numero: d.saas.whatsappNumero },
  };
}
