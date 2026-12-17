"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Banknote,
  ChevronRight,
  ClipboardList,
  CreditCard,
  Loader2,
  MapPin,
  MessageCircle,
  Smartphone,
  Ticket,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { MoneyInput } from "@/components/produtos/money-input";
import { PosTrocoDialog } from "@/components/pos/pos-troco-dialog";
import { Input } from "@/components/ui/input";
import { buscarEnderecoPorCep } from "@/lib/cep";
import {
  erroEnderecoCampos,
  parseEnderecoPedido,
  type EnderecoCampos,
} from "@/lib/endereco-pedido";
import { formatBRL } from "./constants";
import { cn } from "cn";

/* ---------- 1) Escolha: o que editar ---------- */

function Opcao({
  icon: Icon,
  titulo,
  descricao,
  onClick,
  desabilitado,
}: {
  icon: LucideIcon;
  titulo: string;
  descricao: string;
  onClick: () => void;
  desabilitado?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={desabilitado}
      className="flex w-full cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3.5 text-left transition-colors hover:border-primary/40 hover:bg-muted/40 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-border disabled:hover:bg-transparent"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Icon className="size-4 shrink-0" /> {titulo}
        </div>
        <p className="mt-1 pl-6 text-xs leading-snug text-muted-foreground">
          {descricao}
        </p>
      </div>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

export function EditarPedidoEscolhaDialog({
  open,
  onOpenChange,
  onPagamento,
  onItens,
  onEndereco,
  pagamentoBloqueado,
  itensPermitido,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onPagamento: () => void;
  onItens: () => void;
  /** So em pedido de entrega; sem ela a opcao "Endereço de entrega" nao aparece. */
  onEndereco?: () => void;
  /** Motivo para nao deixar trocar o pagamento (ex.: NFC-e ja emitida); null = liberado. */
  pagamentoBloqueado: string | null;
  itensPermitido: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm gap-4 rounded-3xl sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>O que você deseja editar?</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-2.5">
          <Opcao
            icon={CreditCard}
            titulo="Pagamento"
            descricao={
              pagamentoBloqueado ??
              "Troca a forma de pagamento no próprio pedido."
            }
            onClick={onPagamento}
            desabilitado={Boolean(pagamentoBloqueado)}
          />
          {onEndereco && (
            <Opcao
              icon={MapPin}
              titulo="Endereço de entrega"
              descricao="Corrige o endereço. A taxa de entrega não muda."
              onClick={onEndereco}
            />
          )}
          <Opcao
            icon={ClipboardList}
            titulo="Itens do pedido"
            descricao={
              itensPermitido
                ? "Abre o PDV: o pedido atual é cancelado e um novo é criado."
                : "Seu usuário não tem acesso ao PDV."
            }
            onClick={onItens}
            desabilitado={!itensPermitido}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- 2) Editar pagamento ---------- */

type Forma =
  "dinheiro" | "credito" | "debito" | "pix" | "voucher" | "outro" | "fiado";
type Linha = { forma: Forma; valor: number };

const FORMAS: { valor: Forma; label: string; icon: LucideIcon }[] = [
  { valor: "dinheiro", label: "Dinheiro", icon: Banknote },
  { valor: "credito", label: "Crédito", icon: CreditCard },
  { valor: "debito", label: "Débito", icon: CreditCard },
  { valor: "pix", label: "Pix", icon: Smartphone },
  { valor: "voucher", label: "Voucher", icon: Ticket },
  { valor: "outro", label: "Outro", icon: MessageCircle },
  { valor: "fiado", label: "Fiado", icon: Wallet },
];
const LABEL: Record<string, string> = Object.fromEntries(
  FORMAS.map((f) => [f.valor, f.label]),
);
const arred = (n: number) => Math.round(n * 100) / 100;

type Config = {
  base: number;
  taxas: { credito: number; debito: number; voucher: number };
  fiadoAtivo: boolean;
};

type EditarPagamentoProps = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  pedidoId: number;
  pagamentosAtuais: { forma: string; valor: number }[];
  valorPagoAtual: number | null;
  onSalvo: () => void;
};

export function EditarPagamentoDialog(props: EditarPagamentoProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-w-sm gap-4 rounded-3xl sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Editar pagamento</DialogTitle>
        </DialogHeader>
        {/* Corpo montado so com o modal aberto: cada abertura comeca dos pagamentos atuais do pedido. */}
        {props.open && <EditarPagamentoCorpo {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function EditarPagamentoCorpo({
  onOpenChange,
  pedidoId,
  pagamentosAtuais,
  valorPagoAtual,
  onSalvo,
}: EditarPagamentoProps) {
  const [config, setConfig] = useState<Config | null>(null);
  const [linhas, setLinhas] = useState<Linha[]>(() =>
    pagamentosAtuais
      .filter((p) => LABEL[p.forma] && Number(p.valor) > 0)
      .map((p) => ({ forma: p.forma as Forma, valor: Number(p.valor) })),
  );
  const [dinheiroRecebido, setDinheiroRecebido] = useState(() =>
    Number(valorPagoAtual ?? 0),
  );
  const [valorInput, setValorInput] = useState("");
  const [trocoAberto, setTrocoAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);

  /* Valor base do pedido, taxas de cartao/voucher e se o fiado esta ativo. */
  useEffect(() => {
    let ativo = true;
    fetch(`/api/ordermanager/pagamento?id=${pedidoId}`)
      .then((r) => r.json())
      .then((d) => {
        if (!ativo) return;
        if (d.ok)
          setConfig({
            base: Number(d.base),
            taxas: d.taxas,
            fiadoAtivo: Boolean(d.fiadoAtivo),
          });
        else {
          toast.error(d.msg ?? "Erro ao carregar o pagamento.");
          onOpenChange(false);
        }
      })
      .catch(() => toast.error("Falha de conexão."));
    return () => {
      ativo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedidoId]);

  const taxaDe = (forma: string) =>
    (config?.taxas as Record<string, number> | undefined)?.[forma] ?? 0;
  /* Mesma regra do PDV: a taxa de cartao/voucher incide sobre cada linha registrada nessa forma. */
  const taxaExtra = arred(
    linhas.reduce((s, p) => s + p.valor * (taxaDe(p.forma) / 100), 0),
  );
  const total = arred((config?.base ?? 0) + taxaExtra);
  const pago = arred(linhas.reduce((s, p) => s + p.valor, 0));
  const restante = Math.max(0, arred(total - pago));
  const excedente = arred(pago - total);

  /* Campo de valor acompanha o restante (nova linha, linha removida); o operador so digita para um valor diferente. */
  const [restanteAnterior, setRestanteAnterior] = useState<number | null>(null);
  if (config && restante !== restanteAnterior) {
    setRestanteAnterior(restante);
    setValorInput(restante > 0 ? String(restante) : "");
  }

  const digitado = Math.max(0, Number(valorInput.replace(",", ".")) || 0);
  const valorLinha = arred(
    Math.min(digitado > 0 ? digitado : restante, restante),
  );

  function registrar(forma: Forma) {
    if (valorLinha <= 0) return;
    if (forma === "dinheiro") {
      setTrocoAberto(true);
      return;
    }
    setLinhas((prev) => [...prev, { forma, valor: valorLinha }]);
  }

  function confirmarTroco(recebida: number | null) {
    if (valorLinha <= 0) return;
    setLinhas((prev) => [...prev, { forma: "dinheiro", valor: valorLinha }]);
    setDinheiroRecebido(
      (antes) =>
        antes +
        (recebida !== null ? Math.max(recebida, valorLinha) : valorLinha),
    );
    if (recebida !== null && recebida > valorLinha + 0.009)
      toast.success(`Troco: ${formatBRL(recebida - valorLinha)}`);
    setTrocoAberto(false);
  }

  function remover(i: number) {
    if (linhas[i]?.forma === "dinheiro") setDinheiroRecebido(0);
    setLinhas((prev) => prev.filter((_, j) => j !== i));
  }

  async function salvar() {
    setSalvando(true);
    try {
      const dinheiro = linhas
        .filter((p) => p.forma === "dinheiro")
        .reduce((s, p) => s + p.valor, 0);
      const res = await fetch("/api/ordermanager/pagamento", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: pedidoId,
          pagamentos: linhas,
          valor_pago: dinheiro > 0 ? Math.max(dinheiroRecebido, dinheiro) : 0,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        toast.error(data.msg ?? "Erro ao salvar o pagamento.");
        return;
      }
      toast.success("Pagamento atualizado.");
      onOpenChange(false);
      onSalvo();
    } catch {
      toast.error("Falha de conexão ao salvar o pagamento.");
    } finally {
      setSalvando(false);
    }
  }

  const formas = FORMAS.filter(
    (f) => f.valor !== "fiado" || config?.fiadoAtivo,
  );

  return (
    <div
      className={cn(
        "transition-[filter,opacity]",
        trocoAberto && "pointer-events-none opacity-60 blur-sm",
      )}
    >
      {!config ? (
        <div className="flex justify-center py-10">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="space-y-4">
          <MoneyInput
            value={valorInput}
            onChange={setValorInput}
            className="h-11 w-full rounded-full border-0 bg-muted/60 px-4 text-sm font-medium"
            disabled={restante <= 0}
          />

          <div className="space-y-0.5 text-center text-xs">
            <div>
              Total do pedido{" "}
              <span className="font-semibold">{formatBRL(total)}</span>
            </div>
            {restante > 0 && (
              <div className="font-medium text-destructive">
                Restante a cobrar {formatBRL(restante)}
              </div>
            )}
            {excedente > 0.009 && (
              <div className="font-medium text-destructive">
                Pagamentos passam do total em {formatBRL(excedente)}
              </div>
            )}
            {taxaExtra > 0 && (
              <div className="text-muted-foreground">
                Taxa de cartão/voucher repassada {formatBRL(taxaExtra)}
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {formas.map((f) => {
              const Icon = f.icon;
              return (
                <button
                  key={f.valor}
                  type="button"
                  onClick={() => registrar(f.valor)}
                  disabled={restante <= 0}
                  className="flex w-full cursor-pointer flex-col items-center gap-2 rounded-2xl border py-4 text-xs font-medium transition-colors hover:border-primary/40 hover:bg-muted/40 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Icon className="size-4 text-muted-foreground" />
                  {f.label}
                </button>
              );
            })}
          </div>

          {linhas.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium">Pagamentos registrados</p>
              <div className="space-y-1.5">
                {linhas.map((p, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between rounded-xl bg-primary/5 px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-primary">
                      {LABEL[p.forma]}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{formatBRL(p.valor)}</span>
                      <button
                        type="button"
                        onClick={() => remover(i)}
                        aria-label="Remover pagamento"
                        className="cursor-pointer text-muted-foreground hover:text-destructive"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <Button
            className="h-11 w-full cursor-pointer rounded-full"
            onClick={salvar}
            disabled={
              salvando ||
              linhas.length === 0 ||
              restante > 0 ||
              excedente > 0.009
            }
          >
            {salvando ? "Salvando..." : "Salvar pagamento"}
          </Button>
        </div>
      )}

      <PosTrocoDialog
        open={trocoAberto}
        onOpenChange={setTrocoAberto}
        quantiaACobrar={valorLinha}
        onConfirmar={confirmarTroco}
      />
    </div>
  );
}

/* ---------- 3) Editar endereco de entrega ---------- */

function Campo({
  label,
  obrigatorio,
  className,
  children,
}: {
  label: string;
  obrigatorio?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-sm font-medium">
        {label}
        {obrigatorio && <span className="text-destructive">*</span>}
      </span>
      {children}
    </label>
  );
}

const CLASSE_INPUT = "h-10 rounded-full border-0 bg-muted/60 px-4 text-sm";

type EditarEnderecoProps = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  pedidoId: number;
  enderecoAtual: string | null;
  onSalvo: () => void;
};

export function EditarEnderecoDialog(props: EditarEnderecoProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-w-md gap-4 rounded-3xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Editar endereço de entrega</DialogTitle>
        </DialogHeader>
        {/* Corpo montado so com o modal aberto: cada abertura comeca do endereco atual do pedido. */}
        {props.open && <EditarEnderecoCorpo {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function EditarEnderecoCorpo({
  onOpenChange,
  pedidoId,
  enderecoAtual,
  onSalvo,
}: EditarEnderecoProps) {
  const [e, setE] = useState<EnderecoCampos>(() =>
    parseEnderecoPedido(enderecoAtual),
  );
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const erro = erroEnderecoCampos(e);

  const set = (patch: Partial<EnderecoCampos>) =>
    setE((atual) => ({ ...atual, ...patch }));

  /* CEP completo: preenche rua, bairro, cidade e UF (o numero e o complemento ficam). */
  async function mudarCep(valor: string) {
    const digitos = valor.replace(/\D/g, "").slice(0, 8);
    set({ cep: digitos });
    if (digitos.length !== 8) return;
    setBuscandoCep(true);
    try {
      const r = await buscarEnderecoPorCep(digitos);
      if (!r) {
        toast.error("CEP não encontrado.");
        return;
      }
      setE((atual) => ({
        ...atual,
        rua: r.rua || atual.rua,
        bairro: r.bairro || atual.bairro,
        cidade: r.cidade || atual.cidade,
        uf: r.estado || atual.uf,
      }));
    } catch {
      toast.error("Não foi possível consultar o CEP.");
    } finally {
      setBuscandoCep(false);
    }
  }

  async function salvar() {
    if (erro) {
      toast.error(erro);
      return;
    }
    setSalvando(true);
    try {
      const res = await fetch("/api/ordermanager/endereco", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pedidoId, endereco: e }),
      });
      const data = await res.json();
      if (!data.ok) {
        toast.error(data.msg ?? "Erro ao salvar o endereço.");
        return;
      }
      toast.success("Endereço atualizado.");
      onOpenChange(false);
      onSalvo();
    } catch {
      toast.error("Falha de conexão ao salvar o endereço.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="rounded-2xl border px-4 py-3 text-sm text-muted-foreground">
        A taxa de entrega e o total do pedido não mudam.
      </p>

      <Campo label="CEP">
        <div className="relative">
          <Input
            inputMode="numeric"
            placeholder="00000000"
            value={e.cep}
            onChange={(ev) => void mudarCep(ev.target.value)}
            className={CLASSE_INPUT}
          />
          {buscandoCep && (
            <Loader2 className="absolute top-1/2 right-4 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
          )}
        </div>
      </Campo>

      <div className="grid grid-cols-[1fr_6.5rem] gap-2">
        <Campo label="Rua/Avenida" obrigatorio>
          <Input value={e.rua} onChange={(ev) => set({ rua: ev.target.value })} className={CLASSE_INPUT} />
        </Campo>
        <Campo label="Número" obrigatorio>
          <Input value={e.numero} onChange={(ev) => set({ numero: ev.target.value })} className={CLASSE_INPUT} />
        </Campo>
      </div>

      <Campo label="Bairro" obrigatorio>
        <Input value={e.bairro} onChange={(ev) => set({ bairro: ev.target.value })} className={CLASSE_INPUT} />
      </Campo>

      <div className="grid grid-cols-[1fr_4.5rem] gap-2">
        <Campo label="Cidade" obrigatorio>
          <Input value={e.cidade} onChange={(ev) => set({ cidade: ev.target.value })} className={CLASSE_INPUT} />
        </Campo>
        <Campo label="UF" obrigatorio>
          <Input
            value={e.uf}
            maxLength={2}
            onChange={(ev) => set({ uf: ev.target.value.replace(/[^A-Za-z]/g, "").toUpperCase() })}
            className={CLASSE_INPUT}
          />
        </Campo>
      </div>

      <Campo label="Complemento">
        <Input value={e.complemento} onChange={(ev) => set({ complemento: ev.target.value })} className={CLASSE_INPUT} />
      </Campo>

      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" className="cursor-pointer rounded-full" onClick={() => onOpenChange(false)}>
          Cancelar
        </Button>
        <Button className="cursor-pointer rounded-full" onClick={salvar} disabled={salvando || Boolean(erro)}>
          {salvando ? "Salvando..." : "Salvar endereço"}
        </Button>
      </div>
    </div>
  );
}
