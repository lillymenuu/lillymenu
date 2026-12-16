"use client";

import { useState } from "react";
import { XCircle } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "cn";

export type FiltrosAvancados = {
  tipos: string[];
  pagamentos: string[];
  status: string[];
  origens: string[];
};

export const FILTROS_VAZIOS: FiltrosAvancados = { tipos: [], pagamentos: [], status: [], origens: [] };

export function contarFiltros(f: FiltrosAvancados): number {
  return f.tipos.length + f.pagamentos.length + f.status.length + f.origens.length;
}

type Opcao = { valor: string; label: string };

const SECOES: { chave: keyof FiltrosAvancados; titulo: string; opcoes: Opcao[] }[] = [
  {
    chave: "tipos",
    titulo: "Tipo do pedido",
    opcoes: [
      { valor: "entrega", label: "Entrega" },
      { valor: "retirada", label: "Retirada" },
      { valor: "mesa", label: "Comer no local" },
      { valor: "venda_rapida", label: "Venda rápida" },
    ],
  },
  {
    chave: "pagamentos",
    titulo: "Formas de pagamento",
    opcoes: [
      { valor: "dinheiro", label: "Dinheiro" },
      { valor: "credito", label: "Crédito" },
      { valor: "debito", label: "Débito" },
      { valor: "pix", label: "Pix" },
      { valor: "voucher", label: "Voucher" },
      { valor: "fiado", label: "Fiado" },
      { valor: "outro", label: "Outro" },
    ],
  },
  {
    chave: "status",
    titulo: "Status do pedido",
    opcoes: [
      { valor: "pendente", label: "Pendentes" },
      { valor: "aceito", label: "Aceitos" },
      { valor: "preparando", label: "Em preparo" },
      { valor: "entrega", label: "Em entrega" },
      { valor: "finalizado", label: "Finalizados" },
      { valor: "cancelado", label: "Cancelados" },
    ],
  },
  {
    chave: "origens",
    titulo: "Origem",
    /* "lilly" = tudo que nasce no sistema; integracoes (iFood e outras) entram aqui quando existirem. */
    opcoes: [
      { valor: "lilly", label: "Lilly" },
      { valor: "ifood", label: "iFood" },
    ],
  },
];

function Chip({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativo}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
        ativo ? "border-primary bg-primary text-primary-foreground" : "bg-muted/50 text-foreground hover:bg-muted"
      )}
    >
      {children}
      {ativo && <XCircle className="size-3.5" />}
    </button>
  );
}

export function OrderListFiltrosDialog({
  open,
  onOpenChange,
  valor,
  onAplicar,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  valor: FiltrosAvancados;
  onAplicar: (f: FiltrosAvancados) => void;
}) {
  /* Rascunho: so vale ao clicar em Aplicar. Reabre sempre a partir do que esta aplicado. */
  const [rascunho, setRascunho] = useState<FiltrosAvancados>(valor);
  const [abertoAntes, setAbertoAntes] = useState(open);
  if (open !== abertoAntes) {
    setAbertoAntes(open);
    if (open) setRascunho(valor);
  }

  function alternar(chave: keyof FiltrosAvancados, v: string) {
    setRascunho((r) => ({ ...r, [chave]: r[chave].includes(v) ? r[chave].filter((x) => x !== v) : [...r[chave], v] }));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl gap-0 rounded-3xl p-0 sm:max-w-2xl">
        <DialogHeader className="border-b px-6 py-5">
          <DialogTitle className="text-lg font-semibold">Filtros avançados</DialogTitle>
        </DialogHeader>

        <div className="flex max-h-[60dvh] flex-col gap-5 overflow-y-auto px-6 py-5">
          {SECOES.map((secao) => (
            <div key={secao.chave} className="flex flex-col gap-2">
              <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{secao.titulo}</div>
              <div className="flex flex-wrap gap-2">
                <Chip ativo={rascunho[secao.chave].length === 0} onClick={() => setRascunho((r) => ({ ...r, [secao.chave]: [] }))}>
                  Todos
                </Chip>
                {secao.opcoes.map((o) => (
                  <Chip key={o.valor} ativo={rascunho[secao.chave].includes(o.valor)} onClick={() => alternar(secao.chave, o.valor)}>
                    {o.label}
                  </Chip>
                ))}
              </div>
            </div>
          ))}
        </div>

        <DialogFooter className="m-0 rounded-b-3xl border-t bg-transparent px-6 py-4">
          <button
            type="button"
            onClick={() => {
              onAplicar(FILTROS_VAZIOS);
              onOpenChange(false);
            }}
            className="h-10 rounded-full border bg-muted/50 px-5 text-sm font-medium hover:bg-muted"
          >
            Limpar filtros
          </button>
          <button
            type="button"
            onClick={() => {
              onAplicar(rascunho);
              onOpenChange(false);
            }}
            className="h-10 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/85"
          >
            Aplicar filtros
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
