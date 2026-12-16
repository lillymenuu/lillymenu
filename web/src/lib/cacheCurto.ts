/*
 * Cache em memoria com validade curta, por instancia do servidor (no Vercel as instancias sao
 * reaproveitadas entre requisicoes). Usado pra nao repetir no banco, a cada poll do painel, as
 * mesmas consultas de sessao/permissao — economia de compute no Neon. Tem limite de itens: ao
 * passar, descarta os mais antigos.
 */
export class CacheCurto<T> {
  private itens = new Map<string, { valor: T; ate: number }>();

  constructor(
    private readonly validadeMs: number,
    private readonly maxItens = 1000
  ) {}

  get(chave: string): T | undefined {
    const item = this.itens.get(chave);
    if (!item) return undefined;
    if (item.ate <= Date.now()) {
      this.itens.delete(chave);
      return undefined;
    }
    return item.valor;
  }

  set(chave: string, valor: T): void {
    this.itens.delete(chave);
    this.itens.set(chave, { valor, ate: Date.now() + this.validadeMs });
    while (this.itens.size > this.maxItens) {
      const maisAntiga = this.itens.keys().next().value;
      if (maisAntiga === undefined) break;
      this.itens.delete(maisAntiga);
    }
  }

  delete(chave: string): void {
    this.itens.delete(chave);
  }
}
