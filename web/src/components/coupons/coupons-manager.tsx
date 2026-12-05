"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CalendarDays, Link2, Plus, Ticket } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog } from "@/components/ordermanager/confirm-dialog";
import { formatBRL } from "@/components/ordermanager/constants";
import type { Cupom, CuponsListarResposta } from "@/lib/cupons";
import { CouponFormDialog } from "@/components/coupons/coupon-form-dialog";

const MESES = ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."];

/* "2025-03-21 14:02:00" -> "21 mar. 2025" */
function formatarDataCurta(valor: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor ?? "");
  if (!m) return "";
  return `${Number(m[3])} ${MESES[Number(m[2]) - 1] ?? ""} ${m[1]}`;
}

function formatarNumero(n: number): string {
  return Number(n.toFixed(2)).toLocaleString("pt-BR");
}

export function CouponsManager({ dadosIniciais }: { dadosIniciais: CuponsListarResposta }) {
  const [dados, setDados] = useState(dadosIniciais);
  const [carregando, setCarregando] = useState(false);
  const [formAberto, setFormAberto] = useState(false);
  const [editando, setEditando] = useState<Cupom | null>(null);
  const [excluir, setExcluir] = useState<Cupom | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const [alternando, setAlternando] = useState<number | null>(null);

  async function carregar() {
    setCarregando(true);
    try {
      const res = await fetch("/api/coupons");
      const data = await res.json();
      if (!data.ok) {
        toast.error(data.msg ?? "Erro ao carregar cupons.");
        return;
      }
      setDados(data);
    } catch {
      toast.error("Erro ao carregar cupons.");
    } finally {
      setCarregando(false);
    }
  }

  function abrirNovo() {
    setEditando(null);
    setFormAberto(true);
  }

  function abrirEdicao(c: Cupom) {
    setEditando(c);
    setFormAberto(true);
  }

  async function alternarAtivo(c: Cupom, ativo: boolean) {
    setAlternando(c.id);
    setDados((prev) => ({ ...prev, cupons: prev.cupons.map((x) => (x.id === c.id ? { ...x, ativo } : x)) }));
    try {
      const res = await fetch("/api/coupons/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: c.id, ativo: ativo ? 1 : 0 }),
      });
      const data = await res.json();
      if (!data.ok) {
        setDados((prev) => ({ ...prev, cupons: prev.cupons.map((x) => (x.id === c.id ? { ...x, ativo: !ativo } : x)) }));
        toast.error(data.msg ?? "Erro ao atualizar cupom.");
        return;
      }
      toast.success(ativo ? `Cupom ${c.codigo} ativado.` : `Cupom ${c.codigo} pausado.`);
    } catch {
      setDados((prev) => ({ ...prev, cupons: prev.cupons.map((x) => (x.id === c.id ? { ...x, ativo: !ativo } : x)) }));
      toast.error("Erro ao atualizar cupom.");
    } finally {
      setAlternando(null);
    }
  }

  async function copiarLink(codigo: string) {
    const link = `${dados.loja_link_base}${dados.link_slug}?cupom=${codigo}`;
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copiado!");
    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  }

  async function confirmarExclusao() {
    if (!excluir) return;
    setExcluindo(true);
    try {
      const res = await fetch("/api/coupons/excluir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: excluir.id }),
      });
      const data = await res.json();
      if (!data.ok) {
        toast.error(data.msg ?? "Erro ao apagar cupom.");
        return;
      }
      toast.success("Cupom apagado.");
      setExcluir(null);
      carregar();
    } catch {
      toast.error("Erro ao apagar cupom.");
    } finally {
      setExcluindo(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 min-[1800px]:max-w-none p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold">Cupons</h1>
          <p className="text-sm text-muted-foreground">Crie e gerencie cupons de desconto para seus clientes.</p>
        </div>
        <Button className="gap-1.5 rounded-full" onClick={abrirNovo}>
          <Plus className="size-4" /> Adicionar cupom
        </Button>
      </div>

      <div className={`grid grid-cols-1 gap-3 transition-opacity duration-200 sm:grid-cols-2 lg:grid-cols-3 ${carregando ? "opacity-60" : ""}`}>
        {dados.cupons.length === 0 ? (
          <Card className="col-span-full p-8 text-center text-sm text-muted-foreground">Nenhum cupom cadastrado ainda.</Card>
        ) : (
          dados.cupons.map((c) => {
            const ilimitado = c.quantidade_total === 0;
            const disponivel = ilimitado ? 0 : Math.max(0, c.quantidade_total - c.quantidade_usada);
            const esgotado = !ilimitado && disponivel === 0;
            const pctUso = ilimitado ? 0 : Math.min(100, (c.quantidade_usada / c.quantidade_total) * 100);
            const status = !c.ativo
              ? { texto: "Pausado", classe: "bg-muted text-muted-foreground" }
              : esgotado
                ? { texto: "Esgotado", classe: "bg-amber-100 text-amber-700" }
                : { texto: "Ativo", classe: "bg-emerald-100 text-emerald-700" };
            return (
              <Card
                key={c.id}
                className="cursor-pointer gap-0 p-0 transition-shadow [--card-spacing:0px] hover:ring-primary/40"
                onClick={() => abrirEdicao(c)}
              >
                <div className="space-y-3 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Ticket className="size-5 shrink-0 text-primary" />
                      <span className="truncate text-base font-semibold">{c.codigo}</span>
                    </div>
                    <Switch
                      checked={c.ativo}
                      disabled={alternando === c.id}
                      onCheckedChange={(v) => alternarAtivo(c, v)}
                      onClick={(e) => e.stopPropagation()}
                    />
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${status.classe}`}>{status.texto}</span>
                    {c.publico ? <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">Público</span> : null}
                    {c.primeira_compra ? <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">1ª compra</span> : null}
                  </div>

                  <div>
                    <p className="text-2xl font-bold tracking-tight tabular-nums">
                      {c.tipo === "frete" ? "Frete grátis" : c.tipo === "percent" ? `${formatarNumero(c.desconto)}%` : formatBRL(c.desconto)}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {c.tipo === "frete" ? "na entrega" : "de desconto"}
                      {c.minimo > 0 ? (
                        <>
                          {" "}em pedidos acima de <span className="font-semibold text-foreground">{formatBRL(c.minimo)}</span>
                        </>
                      ) : (
                        " em qualquer pedido"
                      )}
                    </p>
                  </div>

                  <div className="space-y-2 pt-1">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="font-medium">{ilimitado ? "Uso ilimitado" : `${disponivel} ${disponivel === 1 ? "disponível" : "disponíveis"}`}</span>
                      <span className="text-muted-foreground">
                        {c.quantidade_usada} {c.quantidade_usada === 1 ? "usado" : "usados"}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pctUso}%` }} />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t px-4 py-3">
                  <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <CalendarDays className="size-4" /> Criado em {formatarDataCurta(c.criado_em)}
                  </span>
                  <button
                    type="button"
                    className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-sm font-medium text-primary transition-colors hover:bg-primary/5"
                    onClick={(e) => {
                      e.stopPropagation();
                      copiarLink(c.codigo);
                    }}
                  >
                    <Link2 className="size-4" /> Copiar link
                  </button>
                </div>
              </Card>
            );
          })
        )}
      </div>

      <CouponFormDialog
        open={formAberto}
        onOpenChange={setFormAberto}
        cupom={editando}
        onSalvo={carregar}
        onExcluir={(c) => {
          setFormAberto(false);
          setExcluir(c);
        }}
      />

      <ConfirmDialog
        open={excluir !== null}
        onOpenChange={(v) => !v && setExcluir(null)}
        titulo="Apagar cupom"
        descricao="Deseja apagar este cupom? Essa ação não poderá ser desfeita."
        confirmando={excluindo}
        textoConfirmar="Apagar"
        onConfirmar={confirmarExclusao}
      />
    </div>
  );
}
