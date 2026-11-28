"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { CheckCircle2, Clock, Copy, ExternalLink, Lock, RefreshCw } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "cn";

type RegistroDns = { tipo: string; nome: string; valor: string; motivo?: string };
type Status =
  | { configurado: false }
  | { configurado: true; dominio: string; ativo: boolean; registros: RegistroDns[]; erro?: string };

const campoClasse = "h-10 w-full rounded-full border-0 bg-muted/60 px-4 text-sm";

function copiar(texto: string) {
  navigator.clipboard?.writeText(texto).then(
    () => toast.success("Copiado."),
    () => toast.error("Não foi possível copiar.")
  );
}

export function DominioDialog({
  open,
  onOpenChange,
  disponivel,
  linkAtual,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Plano tem o recurso menu.dominio_personalizado (Essencial). */
  disponivel: boolean;
  /** Link padrao do cardapio, mostrado como referencia. */
  linkAtual: string;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [entrada, setEntrada] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [confirmandoRemocao, setConfirmandoRemocao] = useState(false);

  const consultar = useCallback(async (silencioso = false) => {
    if (!silencioso) setCarregando(true);
    try {
      const res = await fetch("/api/settings/dominio", { cache: "no-store" });
      const data = await res.json();
      if (data.ok) setStatus(data.status);
      else if (!silencioso) toast.error(data.msg ?? "Erro ao consultar o domínio.");
    } catch {
      if (!silencioso) toast.error("Erro ao consultar o domínio.");
    } finally {
      if (!silencioso) setCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !disponivel) return;
    const t = setTimeout(() => consultar(), 0);
    return () => clearTimeout(t);
  }, [open, disponivel, consultar]);

  // Enquanto aguarda o DNS, confere sozinho a cada 30s.
  const aguardando = status?.configurado === true && !status.ativo && !status.erro;
  useEffect(() => {
    if (!open || !aguardando) return;
    const i = setInterval(() => consultar(true), 30000);
    return () => clearInterval(i);
  }, [open, aguardando, consultar]);

  async function conectar() {
    if (!entrada.trim()) {
      toast.error("Digite o seu domínio.");
      return;
    }
    setEnviando(true);
    try {
      const res = await fetch("/api/settings/dominio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dominio: entrada }),
      });
      const data = await res.json();
      if (!data.ok) {
        toast.error(data.msg ?? "Não foi possível conectar o domínio.");
        return;
      }
      setStatus(data.status);
      setEntrada("");
      toast.success("Domínio adicionado. Agora configure o DNS.");
    } catch {
      toast.error("Não foi possível conectar o domínio.");
    } finally {
      setEnviando(false);
    }
  }

  async function remover() {
    setEnviando(true);
    try {
      const res = await fetch("/api/settings/dominio", { method: "DELETE" });
      const data = await res.json();
      if (!data.ok) {
        toast.error(data.msg ?? "Não foi possível remover o domínio.");
        return;
      }
      setStatus(data.status);
      setConfirmandoRemocao(false);
      toast.success("Domínio removido. O cardápio voltou para o link padrão.");
    } catch {
      toast.error("Não foi possível remover o domínio.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto rounded-3xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Domínio personalizado</DialogTitle>
        </DialogHeader>

        <p className="text-sm text-muted-foreground">
          Use seu próprio domínio (ex.: <strong className="text-foreground">sualoja.com.br</strong>) para os seus clientes acessarem o cardápio.
          {linkAtual ? (
            <>
              {" "}Hoje ele fica em <strong className="break-all text-foreground">{linkAtual.replace(/^https?:\/\//, "")}</strong>.
            </>
          ) : null}
        </p>

        {!disponivel ? (
          <div className="space-y-3 rounded-2xl border border-primary/20 bg-primary/5 p-4">
            <div className="flex items-start gap-2.5">
              <Lock className="mt-0.5 size-4 shrink-0 text-primary" />
              <div>
                <div className="text-sm font-semibold">Disponível no plano Essencial</div>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  Para usar um domínio próprio no seu cardápio, faça o upgrade para o plano Essencial.
                </p>
              </div>
            </div>
            <div className="flex justify-end">
              <Link href="/plan-details" className={cn(buttonVariants(), "rounded-full")}>
                Ver planos
              </Link>
            </div>
          </div>
        ) : carregando && !status ? (
          <div className="py-8 text-center text-sm text-muted-foreground">Carregando...</div>
        ) : status?.configurado ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-2xl border p-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{status.dominio}</div>
                <div
                  className={cn(
                    "mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                    status.ativo ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                  )}
                >
                  {status.ativo ? <CheckCircle2 className="size-3" /> : <Clock className="size-3" />}
                  {status.ativo ? "Ativo" : "Aguardando configuração do DNS"}
                </div>
              </div>
              {status.ativo ? (
                <a
                  href={`https://${status.dominio}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  Abrir <ExternalLink className="size-3" />
                </a>
              ) : null}
            </div>

            {status.erro ? <p className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{status.erro}</p> : null}

            {status.registros.length > 0 ? (
              <div className="space-y-2">
                <div className="text-xs font-semibold tracking-wide text-primary uppercase">Configure no seu provedor de domínio</div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Entre no site onde você comprou o domínio (Registro.br, Hostinger, GoDaddy...), abra a área de <strong>DNS</strong> e
                  crie os registros abaixo. A mudança pode levar de alguns minutos a algumas horas para valer; esta tela confere sozinha.
                </p>
                <div className="overflow-hidden rounded-xl border">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/60 text-[11px] text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">Tipo</th>
                        <th className="px-3 py-2 font-medium">Nome</th>
                        <th className="px-3 py-2 font-medium">Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {status.registros.map((r) => (
                        <tr key={`${r.tipo}-${r.nome}-${r.valor}`} className="border-t align-top">
                          <td className="px-3 py-2 font-semibold">{r.tipo}</td>
                          <td className="px-3 py-2">
                            <button type="button" onClick={() => copiar(r.nome)} className="inline-flex items-center gap-1 font-mono hover:text-primary">
                              {r.nome} <Copy className="size-3 opacity-60" />
                            </button>
                          </td>
                          <td className="px-3 py-2">
                            <button type="button" onClick={() => copiar(r.valor)} className="inline-flex items-start gap-1 text-left font-mono break-all hover:text-primary">
                              {r.valor} <Copy className="mt-0.5 size-3 shrink-0 opacity-60" />
                            </button>
                            {r.motivo ? <div className="mt-0.5 text-[10px] text-muted-foreground">{r.motivo}</div> : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  No Registro.br, deixe o campo Nome vazio quando aparecer <span className="font-mono">@</span>.
                </p>
              </div>
            ) : null}

            {confirmandoRemocao ? (
              <div className="space-y-2 rounded-2xl border border-destructive/30 bg-destructive/5 p-3">
                <p className="text-xs">Remover o domínio? O cardápio volta a funcionar só pelo link padrão.</p>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" className="rounded-full" onClick={() => setConfirmandoRemocao(false)} disabled={enviando}>
                    Cancelar
                  </Button>
                  <Button variant="destructive" size="sm" className="rounded-full" onClick={remover} disabled={enviando}>
                    {enviando ? "Removendo..." : "Remover"}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="space-y-1">
            <Label className="text-xs">Seu domínio</Label>
            <Input
              value={entrada}
              onChange={(e) => setEntrada(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") conectar();
              }}
              placeholder="sualoja.com.br"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className={campoClasse}
            />
            <p className="text-[11px] text-muted-foreground">Você precisa já ter comprado o domínio (por exemplo, no Registro.br).</p>
          </div>
        )}

        {disponivel ? (
          <DialogFooter className="border-t-0 bg-transparent">
            {status?.configurado ? (
              <>
                {!confirmandoRemocao ? (
                  <Button variant="ghost" className="rounded-full text-destructive sm:mr-auto" onClick={() => setConfirmandoRemocao(true)} disabled={enviando}>
                    Remover domínio
                  </Button>
                ) : null}
                {!status.ativo ? (
                  <Button variant="outline" className="rounded-full" onClick={() => consultar()} disabled={carregando}>
                    <RefreshCw className={cn("size-3.5", carregando && "animate-spin")} />
                    {carregando ? "Verificando..." : "Verificar agora"}
                  </Button>
                ) : null}
              </>
            ) : status ? (
              <Button className="rounded-full" onClick={conectar} disabled={enviando}>
                {enviando ? "Conectando..." : "Conectar domínio"}
              </Button>
            ) : null}
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
