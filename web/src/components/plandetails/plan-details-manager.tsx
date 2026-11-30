"use client";

import { useState } from "react";
import { toast } from "sonner";
import { RefreshCw, ArrowUpRight, ReceiptText, Repeat2, Crown, Rocket, Check, MessageCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatBRL } from "@/components/ordermanager/constants";
import { formatDataCurta } from "@/components/cliente/types";
import { HistoricoDialog } from "@/components/plandetails/historico-dialog";
import { RenovacaoPagamento } from "@/components/plandetails/renovacao-pagamento";
import type { AssinaturaDetalheResposta, PlanoTroca } from "@/lib/assinatura";
import { maskTelefone } from "@/lib/telefone";

/** Dias entre hoje e a data (pode ser negativo se ja passou). Mesmo cuidado de fuso do formatDataCurta. */
function diasAte(iso: string | null): number | null {
  if (!iso) return null;
  const comHora = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00` : iso.replace(" ", "T");
  const alvo = new Date(comHora);
  if (Number.isNaN(alvo.getTime())) return null;
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  alvo.setHours(0, 0, 0, 0);
  return Math.round((alvo.getTime() - hoje.getTime()) / 86400000);
}

function badgeInfo(status: string): { texto: string; className: string } {
  if (status === "ativa") {
    return { texto: "Assinatura ativa", className: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400" };
  }
  if (status === "suspensa") {
    return { texto: "Assinatura suspensa", className: "bg-destructive/10 text-destructive" };
  }
  if (status === "cancelada") {
    return { texto: "Assinatura cancelada", className: "bg-destructive/10 text-destructive" };
  }
  return { texto: "Período de teste", className: "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400" };
}

/** Acao em formato de card quadrado: sobe e ganha brilho ao passar o mouse, icone inclina. */
function CardAcao({ icon: Icon, titulo, desc, onClick }: { icon: React.ElementType; titulo: string; desc: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative flex aspect-square flex-col justify-between overflow-hidden rounded-2xl border bg-card p-4 text-left outline-none transition-all duration-300 ease-out hover:border-primary/40 hover:shadow-xl hover:shadow-primary/10 focus-visible:ring-2 focus-visible:ring-primary/50 motion-safe:hover:-translate-y-1 sm:aspect-[4/3]"
    >
      <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 size-32 rounded-full bg-primary/10 opacity-0 blur-2xl transition-opacity duration-300 group-hover:opacity-100" />
      <span className="relative flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/10 transition-all duration-300 group-hover:bg-primary group-hover:text-primary-foreground group-hover:shadow-lg group-hover:shadow-primary/30 motion-safe:group-hover:-rotate-6 motion-safe:group-hover:scale-110">
        <Icon className="size-5" />
      </span>
      <ArrowUpRight
        aria-hidden
        className="absolute right-4 top-4 size-4 text-muted-foreground transition-all duration-300 group-hover:text-primary motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:translate-x-0.5"
      />
      <span className="relative flex flex-col gap-1">
        <span className="text-sm font-semibold tracking-tight">{titulo}</span>
        <span className="text-xs leading-relaxed text-muted-foreground">{desc}</span>
      </span>
    </button>
  );
}

const MAX_FEATURES = 6;

function CardPlano({
  plano,
  destaque,
  trocando,
  bloqueado,
  whatsLinkSuporte,
  onEscolher,
}: {
  plano: PlanoTroca;
  destaque: boolean;
  trocando: boolean;
  bloqueado: boolean;
  whatsLinkSuporte: string;
  onEscolher: () => void;
}) {
  const Icon = destaque ? Crown : Rocket;
  const extras = plano.features.length - MAX_FEATURES;
  return (
    <div
      className={`group relative flex flex-col gap-4 rounded-2xl border p-5 transition-all duration-300 ease-out hover:shadow-xl hover:shadow-primary/10 motion-safe:hover:-translate-y-1 ${
        plano.atual ? "border-primary/50 bg-primary/5" : destaque ? "border-primary/30" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={`flex size-11 items-center justify-center rounded-xl transition-transform duration-300 motion-safe:group-hover:-rotate-6 motion-safe:group-hover:scale-110 ${
            destaque ? "bg-primary text-primary-foreground shadow-lg shadow-primary/30" : "bg-primary/10 text-primary ring-1 ring-primary/10"
          }`}
        >
          <Icon className="size-5" />
        </span>
        {plano.atual ? (
          <Badge className="bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">Plano atual</Badge>
        ) : plano.badge ? (
          <Badge className="bg-primary/10 text-primary ring-1 ring-primary/15">{plano.badge}</Badge>
        ) : null}
      </div>

      <div className="flex flex-col gap-1">
        <div className="text-base font-semibold">{plano.nome}</div>
        <div className="flex items-baseline gap-1">
          <span className="text-2xl font-bold tabular-nums tracking-tight">{formatBRL(plano.valor)}</span>
          <span className="text-xs text-muted-foreground">/mês</span>
        </div>
        {plano.descricao && <p className="text-xs leading-relaxed text-muted-foreground">{plano.descricao}</p>}
      </div>

      {plano.features.length > 0 && (
        <ul className="flex flex-col gap-1.5 text-xs">
          {plano.features.slice(0, MAX_FEATURES).map((f) => (
            <li key={f} className="flex items-start gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <span>{f}</span>
            </li>
          ))}
          {extras > 0 && <li className="pl-[22px] text-muted-foreground">+ {extras} recursos</li>}
        </ul>
      )}

      <div className="mt-auto">
        {plano.atual ? (
          <Button variant="outline" className="w-full rounded-xl font-normal" disabled>
            Seu plano atual
          </Button>
        ) : plano.upgrade ? (
          <Button className="w-full gap-1.5 rounded-xl font-normal" onClick={onEscolher} disabled={trocando || bloqueado}>
            {trocando ? <Loader2 className="size-4 animate-spin" /> : null}
            {trocando ? "Confirmando..." : `Mudar para ${plano.nome}`}
          </Button>
        ) : (
          <a
            href={whatsLinkSuporte}
            target="_blank"
            rel="noopener"
            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border text-sm transition-colors hover:bg-muted"
          >
            <MessageCircle className="size-4" /> Falar com o suporte
          </a>
        )}
      </div>
    </div>
  );
}

export function PlanDetailsManager({ dados }: { dados: AssinaturaDetalheResposta }) {
  const { assinatura, plano, assinatura_desde, loja_nome, saas } = dados;
  const cobrancaPendente = dados.cobranca_pendente;
  const planosTroca = dados.planos_troca;
  const maiorValor = Math.max(0, ...planosTroca.map((p) => p.valor));

  const [trocarAberto, setTrocarAberto] = useState(false);
  const [trocandoId, setTrocandoId] = useState<number | null>(null);
  const [trocarMsg, setTrocarMsg] = useState("");

  const [historicoAberto, setHistoricoAberto] = useState(false);
  const [renovarAberto, setRenovarAberto] = useState(false);

  const [cpf, setCpf] = useState(dados.perfil_cobranca.cpf);
  const [telefone, setTelefone] = useState(maskTelefone(dados.perfil_cobranca.telefone));
  const [salvandoPerfil, setSalvandoPerfil] = useState(false);
  const [perfilPreenchido, setPerfilPreenchido] = useState(
    dados.perfil_cobranca.cpf !== "" && dados.perfil_cobranca.telefone !== ""
  );

  const badge = badgeInfo(assinatura.status);
  const validoAteLabel = assinatura.status === "trial" ? "Trial válido até" : "Válido até";
  const validoAteData = assinatura.status === "trial" ? assinatura.trial_fim : assinatura.ciclo_fim;

  // So libera o botao de Renovar perto do vencimento — sem isso e facil
  // clicar sem querer e gerar uma cobranca pendente meses antes de precisar.
  const diasParaExpirar = diasAte(assinatura.ciclo_fim);
  const podeRenovar = diasParaExpirar === null || diasParaExpirar <= 5;

  const msgReduzirPlano = `Olá, gostaria de reduzir o plano da minha loja ${loja_nome}.`;
  const whatsLinkReduzir = `https://wa.me/${saas.whatsapp_numero}?text=${encodeURIComponent(msgReduzirPlano)}`;
  const msgComprovante = `Ola, segue o comprovante do pagamento da mensalidade da loja ${loja_nome}.`;
  const whatsLink = `https://wa.me/${saas.whatsapp_numero}?text=${encodeURIComponent(msgComprovante)}`;

  async function confirmarTrocaPlano(planoId: number) {
    setTrocandoId(planoId);
    setTrocarMsg("");
    try {
      const res = await fetch("/api/plan-details/trocar-plano", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plano_id: planoId }),
      });
      const data = await res.json();
      if (!data.ok) {
        setTrocarMsg(data.msg ?? "Erro ao trocar de plano.");
        return;
      }
      toast.success(`Plano alterado para ${data.plano_nome}!`);
      setTrocarAberto(false);
      window.location.reload();
    } catch {
      setTrocarMsg("Erro ao trocar de plano.");
    } finally {
      setTrocandoId(null);
    }
  }

  async function salvarPerfilCobranca(e: React.FormEvent) {
    e.preventDefault();
    setSalvandoPerfil(true);
    try {
      const res = await fetch("/api/plan-details/perfil-cobranca", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cpf, telefone }),
      });
      const data = await res.json();
      if (!data.ok) {
        toast.error(data.msg ?? "Erro ao salvar perfil.");
        return;
      }
      toast.success("Perfil salvo com sucesso.");
      setPerfilPreenchido(true);
    } catch {
      toast.error("Erro ao salvar perfil.");
    } finally {
      setSalvandoPerfil(false);
    }
  }

  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col gap-4 p-4 md:p-6">
      <div>
        <h1 className="text-lg font-semibold">Detalhes do seu plano</h1>
        <p className="text-sm text-muted-foreground">Acompanhe sua assinatura, histórico de pagamentos e troque de plano quando quiser.</p>
      </div>

      <Card className="rounded-2xl">
        <CardContent className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1.5">
              <Badge className={badge.className}>{badge.texto}</Badge>
              <div className="text-lg font-semibold">{plano.nome}</div>
              {validoAteData && (
                <div className="text-xs text-muted-foreground">
                  {validoAteLabel}: {formatDataCurta(validoAteData)}
                </div>
              )}
            </div>
            {assinatura.status !== "trial" && podeRenovar && (
              <Button variant="outline" size="sm" className="gap-1.5 rounded-xl font-normal" onClick={() => setRenovarAberto(true)}>
                <RefreshCw className="size-3.5" /> Renovar
              </Button>
            )}
          </div>

          <div className="flex flex-col gap-1.5 rounded-lg border p-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Assinatura</span><span className="font-medium">{formatDataCurta(assinatura_desde)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Valor mensal</span><span className="font-medium">{formatBRL(plano.valor)}</span></div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <CardAcao icon={ReceiptText} titulo="Histórico de transações" desc="Pagamentos e cobranças da assinatura." onClick={() => setHistoricoAberto(true)} />
            <CardAcao
              icon={Repeat2}
              titulo="Trocar de plano"
              desc="Compare os planos e faça upgrade."
              onClick={() => {
                setTrocarMsg("");
                setTrocarAberto(true);
              }}
            />
          </div>
        </CardContent>
      </Card>

      <Dialog open={trocarAberto} onOpenChange={(v) => !trocandoId && setTrocarAberto(v)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Trocar de plano</DialogTitle>
            <p className="text-sm text-muted-foreground">Escolha o plano ideal para a sua operação.</p>
          </DialogHeader>

          {cobrancaPendente && (
            <div className="flex flex-col gap-2 rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-sm dark:border-amber-900/60 dark:bg-amber-950/30 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-amber-800 dark:text-amber-300">Você tem um pagamento em aberto. Finalize-o para trocar de plano.</span>
              <Button
                size="sm"
                className="shrink-0 rounded-xl font-normal"
                onClick={() => {
                  setTrocarAberto(false);
                  setRenovarAberto(true);
                }}
              >
                Finalizar pagamento
              </Button>
            </div>
          )}

          {planosTroca.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum plano disponível no momento.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {planosTroca.map((p) => (
                <CardPlano
                  key={p.id}
                  plano={p}
                  destaque={p.valor === maiorValor}
                  trocando={trocandoId === p.id}
                  bloqueado={!!cobrancaPendente || (trocandoId !== null && trocandoId !== p.id)}
                  whatsLinkSuporte={whatsLinkReduzir}
                  onEscolher={() => confirmarTrocaPlano(p.id)}
                />
              ))}
            </div>
          )}

          {trocarMsg && <p className="text-sm text-destructive">{trocarMsg}</p>}
          <p className="text-xs text-muted-foreground">
            Por aqui só é possível fazer upgrade. Para reduzir de plano,{" "}
            <a href={whatsLinkReduzir} target="_blank" rel="noopener" className="underline">
              fale com o suporte
            </a>
            .
          </p>
        </DialogContent>
      </Dialog>

      {!perfilPreenchido && (
        <Card className="rounded-2xl">
          <CardContent className="flex flex-col gap-3">
            <div>
              <div className="text-base font-medium">Perfil de cobrança</div>
              <p className="text-sm text-muted-foreground">Usado nos detalhes das suas transações.</p>
            </div>
            <form onSubmit={salvarPerfilCobranca} className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="perfil-cpf">CPF</Label>
                  <Input id="perfil-cpf" placeholder="000.000.000-00" value={cpf} onChange={(e) => setCpf(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="perfil-telefone">Telefone</Label>
                  <Input id="perfil-telefone" placeholder="(00) 00000-0000" inputMode="tel" value={telefone} onChange={(e) => setTelefone(maskTelefone(e.target.value))} />
                </div>
              </div>
              <Button type="submit" className="rounded-xl font-normal" disabled={salvandoPerfil}>
                {salvandoPerfil ? "Salvando..." : "Salvar perfil"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <HistoricoDialog open={historicoAberto} onOpenChange={setHistoricoAberto} planoNome={plano.nome} />

      <Dialog open={renovarAberto} onOpenChange={setRenovarAberto}>
        <DialogContent className="max-h-[85vh] max-w-md overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Renovar assinatura</DialogTitle>
          </DialogHeader>
          <RenovacaoPagamento
            cobrancaPendenteInicial={cobrancaPendente}
            planosRenovacao={dados.planos_renovacao}
            saasPixChave={saas.pix_chave}
            saasPixNome={saas.pix_nome}
            whatsLink={whatsLink}
            lojaNome={loja_nome}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
