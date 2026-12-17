/* Relatorio de NFC-e (/nfcereport): rotulos, grupos de status e totais. Usado pela tela e pelo PDF. */

export type StatusNfce = "processando" | "contingencia" | "concluido" | "rejeitado" | "denegado" | "cancelado" | "erro";

/** Tributos aproximados da nota (Lei 12.741/2012, tabela IBPT), lidos do XML autorizado do emissor proprio. */
export type TributosNota = { total: number; federal: number; estadual: number; municipal: number };

export type NotaRelatorio = {
  pedidoId: number;
  pedidoCodigo: string | null;
  numero: string | null;
  serie: string | null;
  status: StatusNfce;
  /** vNF do XML quando existe; senao o total do pedido. */
  valorTotal: number;
  protocolo: string | null;
  chave: string | null;
  pdfUrl: string | null;
  criadoEm: string;
  pagamentos: string[];
  /** null = sem XML no sistema (nota de provedor externo ou ainda nao autorizada). */
  tributos: TributosNota | null;
  homologacao: boolean;
};

export type FiltroStatus = "todas" | "autorizadas" | "canceladas" | "rejeitadas" | "erro" | "processando" | "contingencia";

export const FILTROS_STATUS: { id: FiltroStatus; label: string; status: StatusNfce[] | null }[] = [
  { id: "todas", label: "Todas", status: null },
  { id: "autorizadas", label: "Autorizadas", status: ["concluido"] },
  { id: "canceladas", label: "Canceladas", status: ["cancelado"] },
  { id: "rejeitadas", label: "Rejeitadas", status: ["rejeitado", "denegado"] },
  { id: "erro", label: "Com erro", status: ["erro"] },
  { id: "processando", label: "Processando", status: ["processando"] },
  { id: "contingencia", label: "Em contingência", status: ["contingencia"] },
];

export const STATUS_NFCE_INFO: Record<StatusNfce, { label: string; classe: string; ponto: string }> = {
  concluido: { label: "Autorizada", classe: "bg-emerald-50 text-emerald-700", ponto: "bg-emerald-500" },
  cancelado: { label: "Cancelada", classe: "bg-muted text-muted-foreground", ponto: "bg-neutral-400" },
  rejeitado: { label: "Rejeitada", classe: "bg-red-50 text-red-700", ponto: "bg-red-500" },
  denegado: { label: "Denegada", classe: "bg-red-50 text-red-700", ponto: "bg-red-500" },
  erro: { label: "Com erro", classe: "bg-red-50 text-red-700", ponto: "bg-red-500" },
  processando: { label: "Processando", classe: "bg-amber-50 text-amber-700", ponto: "bg-amber-500" },
  contingencia: { label: "Em contingência", classe: "bg-amber-50 text-amber-700", ponto: "bg-amber-500" },
};

export const PAGAMENTO_LABELS: Record<string, string> = {
  dinheiro: "Dinheiro",
  pix: "Pix",
  credito: "Crédito",
  debito: "Débito",
  fiado: "Fiado",
  cashback: "Cashback",
};

export function filtrarPorStatus(notas: NotaRelatorio[], filtro: FiltroStatus): NotaRelatorio[] {
  const def = FILTROS_STATUS.find((f) => f.id === filtro);
  if (!def?.status) return notas;
  return notas.filter((n) => def.status!.includes(n.status));
}

export function contarPorFiltro(notas: NotaRelatorio[]): Record<FiltroStatus, number> {
  const r = {} as Record<FiltroStatus, number>;
  for (const f of FILTROS_STATUS) r[f.id] = f.status ? notas.filter((n) => f.status!.includes(n.status)).length : notas.length;
  return r;
}

export type ResumoNfce = {
  autorizadas: number;
  valorAutorizado: number;
  canceladas: number;
  valorCancelado: number;
  /** Tributos so das notas autorizadas (cancelada nao gera imposto). */
  tributos: TributosNota;
  /** Notas autorizadas que tem os tributos no XML (as de provedor externo nao tem). */
  autorizadasComTributos: number;
  /** Valor das autorizadas com tributos conhecidos: base do % de carga tributaria. */
  valorComTributos: number;
};

export function resumir(notas: NotaRelatorio[]): ResumoNfce {
  const r: ResumoNfce = {
    autorizadas: 0,
    valorAutorizado: 0,
    canceladas: 0,
    valorCancelado: 0,
    tributos: { total: 0, federal: 0, estadual: 0, municipal: 0 },
    autorizadasComTributos: 0,
    valorComTributos: 0,
  };
  for (const n of notas) {
    if (n.status === "cancelado") {
      r.canceladas += 1;
      r.valorCancelado += n.valorTotal;
    }
    if (n.status !== "concluido") continue;
    r.autorizadas += 1;
    r.valorAutorizado += n.valorTotal;
    if (n.tributos) {
      r.autorizadasComTributos += 1;
      r.valorComTributos += n.valorTotal;
      r.tributos.total += n.tributos.total;
      r.tributos.federal += n.tributos.federal;
      r.tributos.estadual += n.tributos.estadual;
      r.tributos.municipal += n.tributos.municipal;
    }
  }
  const arred = (v: number) => Math.round(v * 100) / 100;
  r.valorAutorizado = arred(r.valorAutorizado);
  r.valorCancelado = arred(r.valorCancelado);
  r.valorComTributos = arred(r.valorComTributos);
  r.tributos = { total: arred(r.tributos.total), federal: arred(r.tributos.federal), estadual: arred(r.tributos.estadual), municipal: arred(r.tributos.municipal) };
  return r;
}

export function formatBRL(valor: number): string {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** "2026-12-05 14:30:00" -> "05/12/2026 14:30" */
export function formatDataHora(dataHora: string): string {
  const [data, hora] = dataHora.split(" ");
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano}${hora ? ` ${hora.slice(0, 5)}` : ""}`;
}

export function rotuloFiltroStatus(filtro: string): string {
  return FILTROS_STATUS.find((f) => f.id === filtro)?.label ?? "Todas";
}
