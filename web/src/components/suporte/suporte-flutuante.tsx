"use client";

import { useEffect, useState } from "react";
import { Loader2, MessageCircle, X } from "lucide-react";
import { cn } from "cn";
import { SuporteChat, type SuporteMensagem } from "@/components/suporte/suporte-chat";

const POLL_NAO_LIDAS_MS = 15000;

/*
 * Bate-papo flutuante do suporte (dashboard). So aparece para lojas que ja iniciaram conversa na
 * tela de Suporte (o servidor decide). As mensagens so sao buscadas ao abrir, porque a busca marca
 * as respostas do suporte como lidas; fechado, mostra o contador de nao lidas.
 */
export function SuporteFlutuante({
  phpAdminUrl,
  lojaNome,
  lojaLogo,
  naoLidasIniciais,
}: {
  phpAdminUrl: string;
  lojaNome: string;
  lojaLogo: string | null;
  naoLidasIniciais: number;
}) {
  const [aberto, setAberto] = useState(false);
  const [mensagens, setMensagens] = useState<SuporteMensagem[] | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [naoLidas, setNaoLidas] = useState(naoLidasIniciais);

  /* Contador de nao lidas enquanto o painel esta fechado. */
  useEffect(() => {
    if (aberto) return;
    let ativo = true;
    async function buscar() {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/suporte/nao-lidas");
        const data = await res.json();
        if (ativo && data.ok) setNaoLidas(Number(data.unread) || 0);
      } catch {
        // proximo poll tenta de novo
      }
    }
    const t = setInterval(buscar, POLL_NAO_LIDAS_MS);
    return () => {
      ativo = false;
      clearInterval(t);
    };
  }, [aberto]);

  async function abrir() {
    setAberto(true);
    setCarregando(true);
    try {
      const res = await fetch("/api/suporte/mensagens?after_id=0");
      const data = await res.json();
      setMensagens(data.ok ? data.mensagens : []);
      setNaoLidas(0);
    } catch {
      setMensagens([]);
    } finally {
      setCarregando(false);
    }
  }

  function fechar() {
    setAberto(false);
    setMensagens(null);
  }

  return (
    <>
      <div
        role="dialog"
        aria-label="Bate-papo com o suporte"
        aria-hidden={!aberto}
        className={cn(
          "fixed z-50 flex flex-col overflow-hidden border bg-card shadow-2xl shadow-black/20 transition-all duration-300 ease-out",
          "inset-x-2 bottom-2 top-16 rounded-2xl sm:inset-x-auto sm:top-auto sm:right-5 sm:bottom-24 sm:h-[min(600px,calc(100dvh-8rem))] sm:w-[380px]",
          aberto ? "pointer-events-auto translate-y-0 scale-100 opacity-100" : "pointer-events-none translate-y-4 scale-95 opacity-0"
        )}
        style={{ transformOrigin: "bottom right" }}
      >
        {aberto &&
          (carregando || !mensagens ? (
            <div className="flex flex-1 items-center justify-center text-muted-foreground">
              <Loader2 className="size-5 animate-spin" />
            </div>
          ) : (
            <SuporteChat
              mensagensIniciais={mensagens}
              phpAdminUrl={phpAdminUrl}
              lojaNome={lojaNome}
              lojaLogo={lojaLogo}
              flutuante
              onFechar={fechar}
            />
          ))}
      </div>

      <button
        type="button"
        onClick={() => (aberto ? fechar() : void abrir())}
        className={cn(
          "group fixed right-4 bottom-4 z-50 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/40 transition-all duration-300 hover:shadow-xl hover:shadow-primary/50 motion-safe:hover:scale-105 active:scale-95 sm:right-5 sm:bottom-5",
          aberto && "max-sm:hidden"
        )}
        aria-label={aberto ? "Fechar bate-papo do suporte" : "Abrir bate-papo do suporte"}
        title={aberto ? "Fechar" : "Falar com o suporte"}
      >
        {!aberto && naoLidas === 0 && (
          <span aria-hidden className="absolute inset-0 rounded-full bg-primary/40 motion-safe:animate-ping [animation-duration:2.5s] [animation-iteration-count:2]" />
        )}
        <span className="relative transition-transform duration-300">
          {aberto ? <X className="size-6" /> : <MessageCircle className="size-6 motion-safe:group-hover:-rotate-12 transition-transform" />}
        </span>
        {!aberto && naoLidas > 0 && (
          <span className="absolute -top-1 -right-1 flex min-w-5 items-center justify-center rounded-full border-2 border-background bg-red-500 px-1 text-[11px] font-bold text-white tabular-nums">
            {naoLidas > 9 ? "9+" : naoLidas}
          </span>
        )}
      </button>
    </>
  );
}
