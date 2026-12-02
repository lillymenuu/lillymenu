"use client";

import { avisarCatalogoAlterado } from "@/lib/catalogoSync";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Grid2x2,
  Tag,
  CalendarCheck,
  Star,
  Box,
  Hourglass,
  Info,
  ImagePlus,
  Trash2,
  ChevronRight,
  Copy,
  ArrowRightLeft,
  Plus,
  Pencil,
  SquarePlus,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ImageCropDialog } from "./image-crop-dialog";
import { ConfigurarDiasDialog } from "./configurar-dias-dialog";
import { MoneyInput } from "./money-input";
import { EstoqueDialog } from "./estoque-dialog";
import { ProdutoVariacoesManageDialog } from "./produto-variacoes-manage-dialog";
import { ProdutoGrupoOpcoesDialog } from "./produto-grupo-opcoes-dialog";
import { ConfirmDialog } from "@/components/ordermanager/confirm-dialog";
import { ProdutoComplementosAba } from "@/components/complementos/produto-complementos-aba";
import type { Categoria, Produto, ProdutoVariacaoItem, ProdutoGrupoOpcoes, ProdutoVariacoesDetalheResposta } from "@/lib/produtos";
import { PRODUTO_IMAGEM_PADRAO } from "@/lib/produtoImagem";
import { ORIGENS_MERCADORIA, type ProdutoFiscalExtra } from "@/lib/produtoFiscal";

type FiscalForm = Record<keyof ProdutoFiscalExtra, string>;
const FISCAL_FORM_VAZIO: FiscalForm = { cest: "", origem: "", icmsAliquota: "", icmsReducaoBase: "", pisCst: "", pisAliquota: "", cofinsCst: "", cofinsAliquota: "" };

function fiscalParaForm(f: ProdutoFiscalExtra | undefined): FiscalForm {
  if (!f) return FISCAL_FORM_VAZIO;
  const num = (v: number | null) => (v === null || v === undefined ? "" : String(v).replace(".", ","));
  return {
    cest: f.cest ?? "",
    origem: f.origem ?? "",
    icmsAliquota: num(f.icmsAliquota),
    icmsReducaoBase: num(f.icmsReducaoBase),
    pisCst: f.pisCst ?? "",
    pisAliquota: num(f.pisAliquota),
    cofinsCst: f.cofinsCst ?? "",
    cofinsAliquota: num(f.cofinsAliquota),
  };
}

const DIAS_LABEL: Record<string, string> = {
  dom: "Dom",
  seg: "Seg",
  ter: "Ter",
  qua: "Qua",
  qui: "Qui",
  sex: "Sex",
  sab: "Sáb",
};

const TITULO_ABA: Record<string, string> = {
  detalhes: "detalhes",
  preco: "preço e variações",
  pontos: "pontos",
  disponibilidade: "disponibilidade",
  complementos: "complementos",
  estoque: "estoque",
  validade: "prazo de validade",
  outros: "outros",
};

export function ProdutoFormDialog({
  open,
  onOpenChange,
  categorias,
  produto,
  categoriaPadrao,
  phpAdminUrl,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  categorias: Categoria[];
  produto: Produto | null;
  categoriaPadrao?: number | null;
  phpAdminUrl: string;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [aba, setAba] = useState("detalhes");
  const [nome, setNome] = useState("");
  const [codigo, setCodigo] = useState("");
  const [ncm, setNcm] = useState("");
  const [cfop, setCfop] = useState("");
  const [icmsSituacaoTributaria, setIcmsSituacaoTributaria] = useState("");
  const [fiscal, setFiscal] = useState<FiscalForm>(FISCAL_FORM_VAZIO);
  const [descricao, setDescricao] = useState("");
  const [categoriaId, setCategoriaId] = useState<string>("");
  const [apenasAgendamento, setApenasAgendamento] = useState(false);
  const [disponivelOrcamento, setDisponivelOrcamento] = useState(false);
  const [qtdMinimaAtiva, setQtdMinimaAtiva] = useState(false);
  const [qtdMinima, setQtdMinima] = useState("1");

  const [preco, setPreco] = useState("");
  const [precoCusto, setPrecoCusto] = useState("");
  const [promoAtiva, setPromoAtiva] = useState(false);
  const [precoPromocional, setPrecoPromocional] = useState("");

  const [temVariacoes, setTemVariacoes] = useState(false);
  const [variacoes, setVariacoes] = useState<ProdutoVariacaoItem[]>([]);
  const [variacoesTitulo, setVariacoesTitulo] = useState("Variações do produto");
  const [variacoesObrigatorio, setVariacoesObrigatorio] = useState(true);
  const [variacoesEstoque, setVariacoesEstoque] = useState(false);
  const [gruposOpcoes, setGruposOpcoes] = useState<ProdutoGrupoOpcoes[]>([]);
  const [variacoesDialogOpen, setVariacoesDialogOpen] = useState(false);
  /** Indice do grupo em edicao em `gruposOpcoes`, ou -1 pra criar um grupo novo. */
  const [grupoDialogIndex, setGrupoDialogIndex] = useState<number | null>(null);

  const [ativo, setAtivo] = useState(true);
  const [disponivelCatalogo, setDisponivelCatalogo] = useState(true);
  const [disponivelMesa, setDisponivelMesa] = useState(true);
  const [diasSemana, setDiasSemana] = useState<string[]>([]);
  const [horarioIni, setHorarioIni] = useState("");
  const [horarioFim, setHorarioFim] = useState("");
  const [diasDialogOpen, setDiasDialogOpen] = useState(false);

  const [pontosGanhoAtivo, setPontosGanhoAtivo] = useState(false);
  const [pontosGanho, setPontosGanho] = useState("1");
  const [pontosCustoAtivo, setPontosCustoAtivo] = useState(false);
  const [pontosCusto, setPontosCusto] = useState("1");

  const [estoqueAtual, setEstoqueAtual] = useState(0);
  const [estoqueDialogOpen, setEstoqueDialogOpen] = useState(false);

  const [dataFabricacao, setDataFabricacao] = useState("");
  const [dataValidade, setDataValidade] = useState("");

  const [transferindo, setTransferindo] = useState(false);
  const [categoriaTransferir, setCategoriaTransferir] = useState<string>("");
  const [duplicando, setDuplicando] = useState(false);

  const [imagemPreview, setImagemPreview] = useState<string | null>(null);
  const [imagemBase64, setImagemBase64] = useState<string | null>(null);
  const [imagemRemover, setImagemRemover] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [confirmExcluirOpen, setConfirmExcluirOpen] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAba("detalhes");
    setErro(null);
    setImagemBase64(null);
    setImagemRemover(false);
    setTransferindo(false);
    if (produto) {
      setNome(produto.nome);
      setCodigo(produto.codigo ?? "");
      setNcm(produto.ncm ?? "");
      setCfop(produto.cfop ?? "");
      setIcmsSituacaoTributaria(produto.icms_situacao_tributaria ?? "");
      setFiscal(fiscalParaForm(produto.fiscal));
      setDescricao(produto.descricao ?? "");
      setCategoriaId(produto.categoria_id ? String(produto.categoria_id) : "");
      setApenasAgendamento(produto.apenas_agendamento === 1);
      setDisponivelOrcamento(produto.disponivel_orcamento === 1);
      setQtdMinimaAtiva((produto.quantidade_minima ?? 0) > 0);
      setQtdMinima(String(produto.quantidade_minima || 1));
      setPreco(String(produto.preco_base));
      setPrecoCusto(produto.preco_custo ? String(produto.preco_custo) : "");
      setPromoAtiva(Boolean(produto.preco_promocional) && produto.promo_desativado !== 1);
      setPrecoPromocional(produto.preco_promocional ? String(produto.preco_promocional) : "");
      setAtivo(produto.ativo === 1);
      setDisponivelCatalogo(produto.disponivel_catalogo !== 0);
      setDisponivelMesa(produto.disponivel_mesa !== 0);
      setDiasSemana(produto.dias_semana ?? []);
      setHorarioIni(produto.horario_ini ?? "");
      setHorarioFim(produto.horario_fim ?? "");
      setPontosGanhoAtivo((produto.pontos_ganho ?? 0) > 0);
      setPontosGanho(String(produto.pontos_ganho || 1));
      setPontosCustoAtivo((produto.pontos_custo ?? 0) > 0);
      setPontosCusto(String(produto.pontos_custo || 1));
      setEstoqueAtual(produto.estoque_quantidade ?? 0);
      setDataFabricacao(produto.data_fabricacao ?? "");
      setDataValidade(produto.data_validade ?? "");
      setTemVariacoes(produto.tem_variacoes === 1);
      setVariacoes([]);
      setVariacoesTitulo("Variações do produto");
      setVariacoesObrigatorio(true);
      setVariacoesEstoque(false);
      setGruposOpcoes([]);
      fetch(`/api/produtos/variacoes-detalhe?id=${produto.id}`)
        .then((r) => r.json())
        .then((data: ProdutoVariacoesDetalheResposta | { ok: false }) => {
          if (!data.ok) return;
          setVariacoes(
            data.variacoes.map((v) => ({ id: v.id, tamanho: v.tamanho, cor: v.cor, preco: v.preco, estoque: v.estoque, estoqueInicial: v.estoque }))
          );
          setVariacoesTitulo(data.variacoes_titulo?.trim() || "Variações do produto");
          setVariacoesObrigatorio(data.variacoes_obrigatorio === 1);
          setVariacoesEstoque(data.variacoes_estoque === 1);
          setGruposOpcoes(
            data.grupos_opcoes.map((g) => ({
              id: g.id,
              titulo: g.titulo,
              tipoSelecao: g.tipo_selecao,
              obrigatorio: g.obrigatorio === 1,
              maxSelecao: g.max_selecao,
              itens: g.itens.map((it) => ({ id: it.id, nome: it.nome, preco: it.preco })),
            }))
          );
        })
        .catch(() => {});
      setCategoriaTransferir(produto.categoria_id ? String(produto.categoria_id) : "");
      setImagemPreview(
        produto.imagem
          ? produto.imagem.startsWith("http")
            ? produto.imagem
            : `${phpAdminUrl}/${produto.imagem}`
          : null
      );
    } else {
      setNome("");
      setCodigo("");
      setNcm("");
      setCfop("");
      setIcmsSituacaoTributaria("");
      setFiscal(FISCAL_FORM_VAZIO);
      setDescricao("");
      setCategoriaId(categoriaPadrao ? String(categoriaPadrao) : "");
      setApenasAgendamento(false);
      setDisponivelOrcamento(false);
      setQtdMinimaAtiva(false);
      setQtdMinima("1");
      setPreco("");
      setPrecoCusto("");
      setPromoAtiva(false);
      setPrecoPromocional("");
      setAtivo(true);
      setDisponivelCatalogo(true);
      setDisponivelMesa(true);
      setDiasSemana([]);
      setHorarioIni("");
      setHorarioFim("");
      setPontosGanhoAtivo(false);
      setPontosGanho("1");
      setPontosCustoAtivo(false);
      setPontosCusto("1");
      setEstoqueAtual(0);
      setDataFabricacao("");
      setDataValidade("");
      setTemVariacoes(false);
      setVariacoes([]);
      setVariacoesTitulo("Variações do produto");
      setVariacoesObrigatorio(true);
      setGruposOpcoes([]);
      setImagemPreview(null);
    }
  }, [open, produto, categoriaPadrao, phpAdminUrl]);

  function handleImagemSelecionada(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCropFile(file);
    setCropOpen(true);
  }

  function handleCropConfirm(dataUrl: string) {
    setImagemBase64(dataUrl);
    setImagemPreview(dataUrl);
    setImagemRemover(false);
  }

  function removerImagem() {
    setImagemBase64(null);
    setImagemPreview(null);
    setImagemRemover(true);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function salvar(categoriaOverride?: string) {
    setErro(null);
    if (!nome.trim()) {
      setAba("detalhes");
      setErro("Informe o nome do produto.");
      return false;
    }
    /* R$ 0,00 e valido: pizza meio a meio cobra so pelos sabores (complementos). */
    const precoNum = parseFloat(preco.replace(",", "."));
    if (preco.trim() === "" || !Number.isFinite(precoNum) || precoNum < 0) {
      setAba("preco");
      setErro("Informe um preço válido.");
      return false;
    }
    if (temVariacoes && variacoes.length === 0) {
      setAba("preco");
      setErro("Informe ao menos uma variação antes de salvar.");
      return false;
    }

    setSalvando(true);
    try {
      const payload = {
        id: produto?.id,
        nome: nome.trim(),
        preco: precoNum,
        categoria_id: categoriaOverride !== undefined ? categoriaOverride || null : categoriaId || null,
        descricao: descricao.trim(),
        codigo: codigo.trim(),
        ncm: ncm.trim(),
        cfop: cfop.trim(),
        icms_situacao_tributaria: icmsSituacaoTributaria.trim(),
        fiscal,
        preco_promocional: promoAtiva && precoPromocional ? parseFloat(precoPromocional.replace(",", ".")) : "",
        preco_custo: precoCusto ? parseFloat(precoCusto.replace(",", ".")) : "",
        promo_desativado: promoAtiva ? 0 : 1,
        ativo,
        apenas_agendamento: apenasAgendamento,
        disponivel_orcamento: disponivelOrcamento,
        quantidade_minima: qtdMinimaAtiva ? Math.max(1, parseInt(qtdMinima, 10) || 1) : 0,
        pontos_ganho: pontosGanhoAtivo ? Math.max(1, parseInt(pontosGanho, 10) || 1) : 0,
        pontos_custo: pontosCustoAtivo ? Math.max(1, parseInt(pontosCusto, 10) || 1) : 0,
        disponivel_catalogo: disponivelCatalogo,
        disponivel_mesa: disponivelMesa,
        dias_semana: diasSemana,
        horario_ini: horarioIni,
        horario_fim: horarioFim,
        data_fabricacao: dataFabricacao,
        data_validade: dataValidade,
        tem_variacoes: temVariacoes,
        variacoes_titulo: variacoesTitulo.trim(),
        variacoes_obrigatorio: variacoesObrigatorio,
        variacoes: temVariacoes
          ? variacoes.map((v) => ({
              id: v.id,
              tamanho: v.tamanho,
              cor: v.cor,
              preco: Number(String(v.preco).replace(",", ".")) || 0,
              estoque: Math.max(0, parseInt(String(v.estoque ?? 0), 10) || 0),
              estoqueInicial: v.estoqueInicial,
            }))
          : [],
        variacoes_estoque: temVariacoes && variacoesEstoque,
        grupos_opcoes: gruposOpcoes.map((g) => ({
          titulo: g.titulo,
          tipo_selecao: g.tipoSelecao,
          obrigatorio: g.obrigatorio,
          max_selecao: g.maxSelecao,
          itens: g.itens.map((it) => ({ nome: it.nome, preco: Number(String(it.preco).replace(",", ".")) || 0 })),
        })),
        imagem_base64: imagemBase64 ?? "",
        imagem_remover: imagemRemover,
      };
      /* sem isso, uma requisicao que trava (rede instavel, upload de imagem
         grande, etc.) deixa o botao "Salvando..." preso pra sempre — o
         usuario nao tem como saber se deve tentar de novo. */
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      let res: Response;
      try {
        res = await fetch("/api/produtos", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setErro(data?.msg ?? "Erro ao salvar produto.");
        return false;
      }
      return true;
    } catch (e) {
      setErro(e instanceof DOMException && e.name === "AbortError" ? "A requisição demorou demais. Tente novamente." : "Erro de conexão. Tente novamente.");
      return false;
    } finally {
      setSalvando(false);
    }
  }

  async function handleSalvarClick() {
    const ok = await salvar();
    if (ok) {
      avisarCatalogoAlterado();
      toast.success(produto ? "Produto atualizado com sucesso" : "Produto criado com sucesso");
      onOpenChange(false);
      router.refresh();
    }
  }

  async function excluir() {
    if (!produto) return;
    setExcluindo(true);
    try {
      await fetch("/api/produtos", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: produto.id }),
      });
      avisarCatalogoAlterado();
      toast.success("Produto excluído com sucesso");
      setConfirmExcluirOpen(false);
      onOpenChange(false);
      router.refresh();
    } finally {
      setExcluindo(false);
    }
  }

  async function duplicar() {
    if (!produto) return;
    setDuplicando(true);
    try {
      const res = await fetch("/api/produto-duplicar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: produto.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErro(data.msg ?? "Erro ao duplicar produto.");
        return;
      }
      avisarCatalogoAlterado();
      toast.success("Produto duplicado com sucesso");
      onOpenChange(false);
      router.refresh();
    } finally {
      setDuplicando(false);
    }
  }

  async function transferir() {
    if (!produto) return;
    setCategoriaId(categoriaTransferir);
    const ok = await salvar(categoriaTransferir);
    if (ok) {
      toast.success("Produto transferido com sucesso");
      setTransferindo(false);
      onOpenChange(false);
      router.refresh();
    }
  }

  const diasResumo =
    diasSemana.length > 0 && horarioIni && horarioFim
      ? `${diasSemana.map((d) => DIAS_LABEL[d] ?? d).join(", ")} · ${horarioIni} às ${horarioFim}`
      : null;

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-[calc(100%-2rem)] overflow-hidden rounded-3xl sm:max-w-[991px]">
        <DialogHeader>
          <DialogTitle>
            {produto ? nome || produto.nome : "Novo produto"} - {TITULO_ABA[aba] ?? "detalhes"}
          </DialogTitle>
        </DialogHeader>

        <div className="scrollbar-hidden flex max-h-[65vh] flex-col overflow-y-auto overflow-x-hidden px-1 pb-1">
        <Tabs value={aba} onValueChange={(v) => v && setAba(v)}>
          <div className="scrollbar-hidden overflow-x-auto">
            <TabsList variant="line" className="w-max [&_[data-slot=tabs-trigger]]:text-[13px]">
              <TabsTrigger value="detalhes">
                <Grid2x2 size={14} /> Detalhes
              </TabsTrigger>
              <TabsTrigger value="preco">
                <Tag size={14} /> Preço e variações
              </TabsTrigger>
              <TabsTrigger value="pontos">
                <Star size={14} /> Pontos
              </TabsTrigger>
              <TabsTrigger value="disponibilidade">
                <CalendarCheck size={14} /> Disponibilidade
              </TabsTrigger>
              <TabsTrigger value="complementos">
                <SquarePlus size={14} /> Complementos
              </TabsTrigger>
              <TabsTrigger value="estoque">
                <Box size={14} /> Estoque
              </TabsTrigger>
              <TabsTrigger value="validade">
                <Hourglass size={14} /> Prazo de validade
              </TabsTrigger>
              <TabsTrigger value="outros">
                <Info size={14} /> Outros
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="detalhes">
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="relative flex size-32 items-center justify-center overflow-hidden rounded-lg border bg-muted"
                  title="Clique para escolher uma imagem"
                >
                  {
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={imagemPreview || PRODUTO_IMAGEM_PADRAO} alt="" className="size-full object-cover" />
                  }
                  <span className="absolute right-1 bottom-1 flex size-6 items-center justify-center rounded-full bg-background/90 text-muted-foreground shadow-sm">
                    <ImagePlus size={13} />
                  </span>
                </button>
                {imagemPreview && (
                  <button
                    type="button"
                    onClick={removerImagem}
                    className="w-fit text-xs text-muted-foreground hover:text-destructive"
                  >
                    Remover imagem
                  </button>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleImagemSelecionada}
                />
              </div>

              <div className="flex flex-col gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="p-nome">
                    Nome do produto<span className="text-destructive">*</span>
                  </Label>
                  <Input id="p-nome" value={nome} onChange={(e) => setNome(e.target.value)} className="h-10 w-full rounded-full border-0 bg-muted/60 px-4 text-sm" />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="p-descricao">Descrição do produto</Label>
                  <textarea
                    id="p-descricao"
                    value={descricao}
                    onChange={(e) => setDescricao(e.target.value)}
                    rows={2}
                    placeholder="Descreva o produto"
                    className="rounded-2xl border-0 bg-muted/60 px-4 py-2.5 text-sm outline-none placeholder:text-muted-foreground/70 focus-visible:ring-3 focus-visible:ring-primary/60"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="p-codigo">Código do produto (PDV)</Label>
                  <Input
                    id="p-codigo"
                    value={codigo}
                    onChange={(e) => setCodigo(e.target.value)}
                    placeholder="Ex.: 123"
                    className="h-10 max-w-64 rounded-full border-0 bg-muted/60 px-4 text-sm"
                  />
                </div>

                <div className="flex gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="p-ncm">NCM (NFCe)</Label>
                    <Input
                      id="p-ncm"
                      value={ncm}
                      onChange={(e) => setNcm(e.target.value.replace(/\D/g, "").slice(0, 8))}
                      placeholder="Ex.: 21069090"
                      className="h-10 max-w-36 rounded-full border-0 bg-muted/60 px-4 text-sm"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="p-cfop">CFOP (NFCe)</Label>
                    <Input
                      id="p-cfop"
                      value={cfop}
                      onChange={(e) => setCfop(e.target.value.replace(/\D/g, "").slice(0, 4))}
                      placeholder="Ex.: 5102"
                      className="h-10 max-w-36 rounded-full border-0 bg-muted/60 px-4 text-sm"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="p-icms">CST/CSOSN (NFCe)</Label>
                    <Input
                      id="p-icms"
                      value={icmsSituacaoTributaria}
                      onChange={(e) => setIcmsSituacaoTributaria(e.target.value.replace(/\D/g, "").slice(0, 3))}
                      placeholder="Ex.: 102"
                      className="h-10 max-w-36 rounded-full border-0 bg-muted/60 px-4 text-sm"
                    />
                  </div>
                </div>

                <details className="group rounded-2xl border px-4 py-3" open={Object.values(fiscal).some(Boolean)}>
                  <summary className="cursor-pointer list-none text-sm font-medium marker:content-none [&::-webkit-details-marker]:hidden">
                    Mais dados fiscais (NFCe) <span className="font-normal text-muted-foreground">— CEST, origem e alíquotas do Regime Normal</span>
                  </summary>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Empresas do Simples Nacional normalmente podem deixar em branco (origem nacional, PIS/COFINS 49). No Regime Normal, preencha conforme o seu
                    contador: alíquota de ICMS é exigida com CST 00/20, e a de PIS/COFINS com CST 01/02.
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-3.5 sm:grid-cols-4">
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="p-cest">CEST</Label>
                      <Input
                        id="p-cest"
                        value={fiscal.cest}
                        onChange={(e) => setFiscal((f) => ({ ...f, cest: e.target.value.replace(/\D/g, "").slice(0, 7) }))}
                        placeholder="Opcional"
                        className="h-10 rounded-full border-0 bg-muted/60 px-4 text-sm"
                      />
                    </div>
                    <div className="col-span-1 flex flex-col gap-1.5 sm:col-span-3">
                      <Label>Origem da mercadoria</Label>
                      <Select items={ORIGENS_MERCADORIA} value={fiscal.origem || "0"} onValueChange={(v) => setFiscal((f) => ({ ...f, origem: v ?? "" }))}>
                        <SelectTrigger className="h-10 w-full rounded-full border-0 bg-muted/60 px-4">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(ORIGENS_MERCADORIA).map(([v, label]) => (
                            <SelectItem key={v} value={v}>
                              {label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {(
                      [
                        ["icmsAliquota", "Alíquota ICMS (%)", "Ex.: 20,00"],
                        ["icmsReducaoBase", "Redução base ICMS (%)", "Só CST 20"],
                        ["pisCst", "CST PIS", "Ex.: 01"],
                        ["pisAliquota", "Alíquota PIS (%)", "Ex.: 0,65"],
                        ["cofinsCst", "CST COFINS", "Ex.: 01"],
                        ["cofinsAliquota", "Alíquota COFINS (%)", "Ex.: 3,00"],
                      ] as const
                    ).map(([campo, rotulo, exemplo]) => (
                      <div key={campo} className="flex flex-col gap-1.5">
                        <Label htmlFor={`p-${campo}`}>{rotulo}</Label>
                        <Input
                          id={`p-${campo}`}
                          inputMode="decimal"
                          value={fiscal[campo]}
                          onChange={(e) =>
                            setFiscal((f) => ({
                              ...f,
                              [campo]: campo.endsWith("Cst") ? e.target.value.replace(/\D/g, "").slice(0, 2) : e.target.value.replace(/[^\d,.]/g, "").slice(0, 8),
                            }))
                          }
                          placeholder={exemplo}
                          className="h-10 rounded-full border-0 bg-muted/60 px-4 text-sm"
                        />
                      </div>
                    ))}
                  </div>
                </details>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                    <div>
                      <div className="text-sm font-medium">Produto apenas por agendamento</div>
                      <div className="text-xs text-muted-foreground">
                        Ao marcar essa opção o produto só poderá ser vendido por agendamento.
                      </div>
                    </div>
                    <Switch checked={apenasAgendamento} onCheckedChange={(v) => setApenasAgendamento(v === true)} />
                  </div>

                  <div className="flex flex-col gap-2 rounded-lg border p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium">Quantidade mínima para pedido</div>
                        <div className="text-xs text-muted-foreground">
                          Ao habilitar seus clientes terão que pedir uma quantidade mínima desse produto.
                        </div>
                      </div>
                      <Switch checked={qtdMinimaAtiva} onCheckedChange={(v) => setQtdMinimaAtiva(v === true)} />
                    </div>
                    {qtdMinimaAtiva && (
                      <Input
                        type="number"
                        min={1}
                        value={qtdMinima}
                        onChange={(e) => setQtdMinima(e.target.value)}
                        className="h-10 max-w-32 rounded-full border-0 bg-muted/60 px-4 text-sm"
                      />
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                    <div>
                      <div className="text-sm font-medium">Produto disponível para Orçamento</div>
                      <div className="text-xs text-muted-foreground">
                        Ao habilitar, esse produto aparece no modal de Novo orçamento da tela de orçamentos.
                      </div>
                    </div>
                    <Switch checked={disponivelOrcamento} onCheckedChange={(v) => setDisponivelOrcamento(v === true)} />
                  </div>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="preco">
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="p-preco">Preço</Label>
                  <MoneyInput id="p-preco" value={preco} onChange={setPreco} className="h-10 w-48 rounded-full border-0 bg-muted/60 px-4 text-sm" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="p-preco-custo">Preço de custo</Label>
                  <MoneyInput
                    id="p-preco-custo"
                    value={precoCusto}
                    onChange={setPrecoCusto}
                    className="h-10 w-48 rounded-full border-0 bg-muted/60 px-4 text-sm"
                  />
                  <span className="text-xs text-muted-foreground">Uso interno: preenche o custo no controle de desperdício.</span>
                </div>
              </div>

              <div className="flex flex-col gap-3 rounded-lg border p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium">Habilitar preço promocional</span>
                  <Switch checked={promoAtiva} onCheckedChange={(v) => setPromoAtiva(v === true)} />
                </div>
                {promoAtiva && (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="p-preco-promo">Preço promocional</Label>
                    <MoneyInput
                      id="p-preco-promo"
                      value={precoPromocional}
                      onChange={setPrecoPromocional}
                      className="h-10 max-w-48 rounded-full border-0 bg-muted/60 px-4 text-sm"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                <div>
                  <div className="text-sm font-medium">Seu produto possui diferentes preços, tamanhos ou cores?</div>
                  <div className="text-xs text-muted-foreground">
                    Habilite essa opção caso seu produto tenha diferentes preços, tamanhos, cores
                  </div>
                </div>
                <Switch checked={temVariacoes} onCheckedChange={(v) => setTemVariacoes(v === true)} />
              </div>

              {temVariacoes && (
                <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                  <div>
                    <div className="text-sm font-medium">{variacoesTitulo}</div>
                    <div className="text-xs text-muted-foreground">Adicione tamanhos, cores ou preços diferentes para este produto.</div>
                    <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-primary">
                      {variacoes.length === 0
                        ? "Nenhuma variação cadastrada."
                        : `${variacoes.length} variação${variacoes.length > 1 ? "ões" : ""} cadastrada${variacoes.length > 1 ? "s" : ""}.`}
                      <span className="text-muted-foreground">· {variacoesObrigatorio ? "Obrigatório" : "Opcional"}</span>
                      {variacoesEstoque && <span className="text-muted-foreground">· Estoque por variação</span>}
                    </div>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={() => setVariacoesDialogOpen(true)} className="shrink-0">
                    Gerenciar
                  </Button>
                </div>
              )}

              {gruposOpcoes.map((grupo, idx) => (
                <div key={grupo.id ?? `novo-${idx}`} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                  <div>
                    <div className="text-sm font-medium">{grupo.titulo}</div>
                    <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-primary">
                      {grupo.itens.length} opç{grupo.itens.length === 1 ? "ão" : "ões"} cadastrada{grupo.itens.length === 1 ? "" : "s"}.
                      <span className="text-muted-foreground">
                        · {grupo.obrigatorio ? "Obrigatório" : "Opcional"} · {grupo.tipoSelecao === "multipla" ? "Seleção múltipla" : "Seleção única"}
                        {grupo.tipoSelecao === "multipla" && grupo.maxSelecao > 0 ? ` · até ${grupo.maxSelecao}` : ""}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button type="button" size="sm" variant="outline" onClick={() => setGrupoDialogIndex(idx)}>
                      <Pencil size={14} /> Editar
                    </Button>
                    <button
                      type="button"
                      onClick={() => setGruposOpcoes((prev) => prev.filter((_, i) => i !== idx))}
                      className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      aria-label="Excluir grupo"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={() => setGrupoDialogIndex(-1)}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-dashed p-3 text-sm font-medium text-muted-foreground hover:bg-muted/50"
              >
                <Plus size={15} /> Adicionar grupo de opções
              </button>
            </div>
          </TabsContent>

          <TabsContent value="pontos">
            <div className="flex flex-col gap-4">
              <p className="text-sm text-muted-foreground">
                O cliente ganha pontos em compras e usa o saldo para resgatar produtos. Abaixo você
                configura quanto este produto gera de pontos ao ser comprado e quanto custa em
                pontos para ser resgatado.
              </p>
              <div className="flex flex-col gap-2 rounded-lg border p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium">Ativar ganho de pontos</div>
                    <div className="text-xs text-muted-foreground">
                      O cliente acumula pontos a cada compra deste produto.
                    </div>
                  </div>
                  <Switch checked={pontosGanhoAtivo} onCheckedChange={(v) => setPontosGanhoAtivo(v === true)} />
                </div>
                {pontosGanhoAtivo && (
                  <Input
                    type="number"
                    min={1}
                    value={pontosGanho}
                    onChange={(e) => setPontosGanho(e.target.value)}
                    className="h-10 max-w-32 rounded-full border-0 bg-muted/60 px-4 text-sm"
                  />
                )}
              </div>
              <div className="flex flex-col gap-2 rounded-lg border p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium">Ativar troca por pontos</div>
                    <div className="text-xs text-muted-foreground">
                      O cliente pode usar o saldo de pontos para resgatar este produto.
                    </div>
                  </div>
                  <Switch checked={pontosCustoAtivo} onCheckedChange={(v) => setPontosCustoAtivo(v === true)} />
                </div>
                {pontosCustoAtivo && (
                  <Input
                    type="number"
                    min={1}
                    value={pontosCusto}
                    onChange={(e) => setPontosCusto(e.target.value)}
                    className="h-10 max-w-32 rounded-full border-0 bg-muted/60 px-4 text-sm"
                  />
                )}
              </div>
            </div>
          </TabsContent>

          <TabsContent value="disponibilidade">
            <div className="flex flex-col gap-4">
              <div className="rounded-lg border p-3">
                <div className="text-sm font-medium">Produto para dias específicos</div>
                <div className="text-xs text-muted-foreground">
                  Configure esse produto para que ele apareça apenas em dias específicos da semana.
                </div>
                <button
                  type="button"
                  onClick={() => setDiasDialogOpen(true)}
                  className="mt-1.5 text-sm font-medium text-primary hover:underline"
                >
                  Configurar dias
                </button>
                {diasResumo && (
                  <div className="mt-1.5 text-xs text-muted-foreground">
                    {diasResumo}{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setDiasSemana([]);
                        setHorarioIni("");
                        setHorarioFim("");
                      }}
                      className="text-destructive hover:underline"
                    >
                      remover
                    </button>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                <div>
                  <div className="text-sm font-medium">Produto indisponível</div>
                  <div className="text-xs text-muted-foreground">Ao pausar o produto ele não estará disponível para venda.</div>
                </div>
                <Switch checked={!ativo} onCheckedChange={(v) => setAtivo(v !== true)} />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                <div>
                  <div className="text-sm font-medium">Disponível para comprar no seu catálogo digital (menu)</div>
                  <div className="text-xs text-muted-foreground">Produto disponível no link para compra no seu menu digital.</div>
                </div>
                <Switch checked={disponivelCatalogo} onCheckedChange={(v) => setDisponivelCatalogo(v === true)} />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                <div>
                  <div className="text-sm font-medium">Disponível para pedidos na mesa (qrcode mesa)</div>
                  <div className="text-xs text-muted-foreground">Produto disponível para pedidos na mesa através do qrcode.</div>
                </div>
                <Switch checked={disponivelMesa} onCheckedChange={(v) => setDisponivelMesa(v === true)} />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="complementos">
            <ProdutoComplementosAba produtoId={produto?.id ?? null} />
          </TabsContent>

          <TabsContent value="estoque">
            {!produto ? (
              <div className="flex flex-col items-center gap-2 py-14 text-center text-muted-foreground">
                <Box size={24} />
                <p className="text-sm">Salve o produto primeiro para gerenciar o estoque.</p>
              </div>
            ) : temVariacoes && variacoesEstoque ? (
              <div className="flex flex-col gap-2">
                <p className="text-xs text-muted-foreground">
                  Este produto controla o estoque por variação. O estoque do produto é a soma das variações.
                </p>
                {variacoes.map((v, idx) => {
                  const qtd = Math.max(0, parseInt(String(v.estoque ?? 0), 10) || 0);
                  return (
                    <div key={v.id ?? `nova-${idx}`} className="rounded-lg border p-3">
                      <div className="text-sm font-semibold">
                        {nome || produto.nome} · {[v.tamanho, v.cor].filter(Boolean).join(" - ") || "Variação"}
                      </div>
                      <div className={`mt-1 flex items-center gap-1 text-xs ${qtd > 0 ? "text-emerald-600" : "text-destructive"}`}>
                        {qtd > 0 ? "✓" : "✕"} {qtd} em estoque
                      </div>
                    </div>
                  );
                })}
                <div className="flex justify-end">
                  <Button size="sm" className="rounded-full" onClick={() => setVariacoesDialogOpen(true)}>
                    Editar estoque das variações
                  </Button>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border p-3">
                <div className="text-sm font-semibold">{nome || produto.nome}</div>
                <div
                  className={`mt-1 flex items-center gap-1 text-xs ${estoqueAtual > 0 ? "text-emerald-600" : "text-destructive"}`}
                >
                  {estoqueAtual > 0 ? "✓" : "✕"} {estoqueAtual} em estoque
                </div>
                <div className="mt-3 flex justify-end">
                  <Button size="sm" className="rounded-full" onClick={() => setEstoqueDialogOpen(true)}>
                    Editar estoque
                  </Button>
                </div>
              </div>
            )}
          </TabsContent>

          <TabsContent value="validade">
            <div className="flex flex-col gap-4">
              <div className="rounded-lg border p-3">
                <div className="text-sm font-medium">Prazo de validade</div>
                <div className="text-xs text-muted-foreground">
                  Informe a data de fabricação e até quando o produto pode ser vendido. Quando a validade estiver
                  próxima do vencimento, você recebe um aviso no painel administrativo — essa informação não
                  aparece para o cliente no cardápio.
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="p-data-fabricacao">Data de fabricação</Label>
                  <Input
                    id="p-data-fabricacao"
                    type="date"
                    value={dataFabricacao}
                    onChange={(e) => setDataFabricacao(e.target.value)}
                    className="h-10 w-full rounded-full border-0 bg-muted/60 pr-5 pl-4 text-sm"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="p-data-validade">Data de validade</Label>
                  <Input
                    id="p-data-validade"
                    type="date"
                    value={dataValidade}
                    onChange={(e) => setDataValidade(e.target.value)}
                    className="h-10 w-full rounded-full border-0 bg-muted/60 pr-5 pl-4 text-sm"
                  />
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="outros">
            {!produto ? (
              <div className="flex flex-col items-center gap-2 py-14 text-center text-muted-foreground">
                <Info size={24} />
                <p className="text-sm">Salve o produto primeiro para transferir ou duplicar.</p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="rounded-lg border p-3">
                  <button
                    type="button"
                    onClick={() => setTransferindo((v) => !v)}
                    className="flex w-full items-center justify-between gap-3 text-left"
                  >
                    <div className="flex items-center gap-2.5">
                      <ArrowRightLeft size={16} className="text-muted-foreground" />
                      <div>
                        <div className="text-sm font-medium">Transferir produto</div>
                        <div className="text-xs text-muted-foreground">
                          Criou o produto na categoria errada ou deseja movê-lo?
                        </div>
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-muted-foreground" />
                  </button>
                  {transferindo && (
                    <div className="mt-3 flex items-center gap-2">
                      <Select
                        items={Object.fromEntries(categorias.map((c) => [String(c.id), c.nome]))}
                        value={categoriaTransferir}
                        onValueChange={(v) => setCategoriaTransferir(v ?? "")}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Sem categoria" />
                        </SelectTrigger>
                        <SelectContent>
                          {categorias.map((c) => (
                            <SelectItem key={c.id} value={String(c.id)}>
                              {c.nome}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button size="sm" onClick={transferir} disabled={salvando}>
                        Transferir
                      </Button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={duplicar}
                  disabled={duplicando}
                  className="flex w-full items-center justify-between gap-3 rounded-lg border p-3 text-left"
                >
                  <div className="flex items-center gap-2.5">
                    <Copy size={16} className="text-muted-foreground" />
                    <div>
                      <div className="text-sm font-medium">Duplicar produto</div>
                      <div className="text-xs text-muted-foreground">Tem outro parecido e deseja duplicá-lo?</div>
                    </div>
                  </div>
                  <ChevronRight size={16} className="text-muted-foreground" />
                </button>
              </div>
            )}
          </TabsContent>
        </Tabs>

        {erro && <p className="text-sm text-destructive">{erro}</p>}
        </div>

        {/* a aba Complementos salva na hora (vincular/desvincular), sem o Salvar do produto */}
        {aba !== "complementos" && (
        <DialogFooter className={`border-t-0 bg-transparent ${produto ? "sm:justify-between" : ""}`}>
          {produto && (
            <Button
              variant="destructive"
              onClick={() => setConfirmExcluirOpen(true)}
              disabled={excluindo}
              className="gap-1.5 rounded-full"
            >
              <Trash2 size={14} /> Deletar produto
            </Button>
          )}
          <Button onClick={handleSalvarClick} disabled={salvando} className="w-full rounded-full sm:w-auto sm:min-w-40">
            {salvando ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
    <ImageCropDialog open={cropOpen} onOpenChange={setCropOpen} file={cropFile} onConfirm={handleCropConfirm} />
    <ConfigurarDiasDialog
      open={diasDialogOpen}
      onOpenChange={setDiasDialogOpen}
      diasSemana={diasSemana}
      horarioIni={horarioIni}
      horarioFim={horarioFim}
      onConfirm={(dias, ini, fim) => {
        setDiasSemana(dias);
        setHorarioIni(ini);
        setHorarioFim(fim);
      }}
    />
    <EstoqueDialog
      open={estoqueDialogOpen}
      onOpenChange={setEstoqueDialogOpen}
      produtoId={produto?.id ?? null}
      phpAdminUrl={phpAdminUrl}
      onSaved={(novaQuantidade) => setEstoqueAtual(novaQuantidade)}
      onDeleted={() => setEstoqueAtual(0)}
    />
    <ConfirmDialog
      open={confirmExcluirOpen}
      onOpenChange={setConfirmExcluirOpen}
      titulo="Deletar produto"
      descricao={`Tem certeza que deseja excluir "${produto?.nome}"? Essa ação não pode ser desfeita.`}
      confirmando={excluindo}
      textoConfirmar="Deletar"
      onConfirmar={excluir}
    />
    <ProdutoVariacoesManageDialog
      open={variacoesDialogOpen}
      onOpenChange={setVariacoesDialogOpen}
      titulo={variacoesTitulo}
      obrigatorio={variacoesObrigatorio}
      controlaEstoque={variacoesEstoque}
      variacoes={variacoes}
      onSalvar={(dados) => {
        setVariacoesTitulo(dados.titulo);
        setVariacoesObrigatorio(dados.obrigatorio);
        setVariacoesEstoque(dados.controlaEstoque);
        setVariacoes(dados.variacoes);
      }}
    />
    <ProdutoGrupoOpcoesDialog
      open={grupoDialogIndex !== null}
      onOpenChange={(v) => !v && setGrupoDialogIndex(null)}
      grupo={grupoDialogIndex !== null && grupoDialogIndex >= 0 ? gruposOpcoes[grupoDialogIndex] : null}
      onSalvar={(grupo) => {
        setGruposOpcoes((prev) => {
          if (grupoDialogIndex !== null && grupoDialogIndex >= 0) {
            return prev.map((g, i) => (i === grupoDialogIndex ? grupo : g));
          }
          return [...prev, grupo];
        });
      }}
    />
    </>
  );
}
