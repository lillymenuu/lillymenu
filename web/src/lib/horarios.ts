/*
 * Horario de funcionamento da loja (config "horarios_semana"), com ate 2 turnos por dia.
 *
 * Formato por dia (chave 1=Dom ... 7=Sab): { inicio, fim, turno2?: { inicio, fim } }.
 * inicio/fim sao o 1o turno (formato antigo, um horario por dia, continua valido).
 * Turno que passa da meia-noite: fim <= inicio (ex.: 18:00 -> 02:00). Ele comeca no dia
 * configurado e termina no dia seguinte: a 01:00 de sabado conta o turno de sexta.
 */

export type Turno = { inicio: string; fim: string };
export type HorarioSemanaDia = { inicio?: string; fim?: string; turno2?: { inicio?: string; fim?: string } | null };
export type HorariosSemana = Record<string, HorarioSemanaDia | null | undefined>;

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function minutos(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** Passa da meia-noite (termina no dia seguinte). */
export function viraDia(t: Turno): boolean {
  return minutos(t.fim) <= minutos(t.inicio);
}

/** Turnos validos de um dia, na ordem (1o, 2o). */
export function turnosDoDia(h: HorarioSemanaDia | null | undefined): Turno[] {
  if (!h) return [];
  const lista: Turno[] = [];
  if (h.inicio && h.fim && HHMM.test(h.inicio) && HHMM.test(h.fim)) lista.push({ inicio: h.inicio, fim: h.fim });
  const t2 = h.turno2;
  if (lista.length > 0 && t2?.inicio && t2?.fim && HHMM.test(t2.inicio) && HHMM.test(t2.fim)) lista.push({ inicio: t2.inicio, fim: t2.fim });
  return lista;
}

/** Dia anterior na convencao 1=Dom ... 7=Sab. */
export function diaAnterior(dia: number): number {
  return dia === 1 ? 7 : dia - 1;
}

/**
 * Turno em andamento agora (ou null). `turnosDe(dia)` devolve os turnos daquele dia;
 * olha os turnos de hoje e o turno de ontem que passou da meia-noite.
 */
export function turnoAtual(turnosDe: (dia: number) => Turno[], diaHoje: number, hora: string): Turno | null {
  const agora = minutos(hora);
  for (const t of turnosDe(diaHoje)) {
    const ini = minutos(t.inicio);
    const fim = minutos(t.fim);
    if (viraDia(t) ? agora >= ini : agora >= ini && agora <= fim) return t;
  }
  for (const t of turnosDe(diaAnterior(diaHoje))) {
    if (viraDia(t) && agora <= minutos(t.fim)) return t;
  }
  return null;
}

const NOMES_CURTOS: Record<number, string> = { 1: "Dom", 2: "Seg", 3: "Ter", 4: "Qua", 5: "Qui", 6: "Sex", 7: "Sab" };

/** Texto da proxima abertura ("hoje às 18:00", "Seg às 10:00") ou "" se nao ha horario na semana. */
export function proximaAbertura(turnosDe: (dia: number) => Turno[], diaHoje: number, hora: string): string {
  const agora = minutos(hora);
  const hoje = turnosDe(diaHoje).find((t) => minutos(t.inicio) > agora);
  if (hoje) return `hoje às ${hoje.inicio}`;
  for (let i = 1; i <= 7; i++) {
    const dia = ((diaHoje - 1 + i) % 7) + 1;
    const t = turnosDe(dia)[0];
    if (t) return i === 1 ? `amanhã às ${t.inicio}` : `${NOMES_CURTOS[dia]} às ${t.inicio}`;
  }
  return "";
}

/** Lê o JSON de horarios_semana com seguranca. */
export function lerHorariosSemana(raw: string | null | undefined): HorariosSemana {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as HorariosSemana) : {};
  } catch {
    return {};
  }
}

/**
 * Valida os turnos de um dia: com 2 turnos, so o 2o pode passar da meia-noite e ele comeca
 * depois do fim do 1o. Devolve a mensagem de erro ou null.
 */
export function erroTurnos(turnos: Turno[]): string | null {
  for (const t of turnos) {
    if (!HHMM.test(t.inicio) || !HHMM.test(t.fim)) return "Preencha os horários.";
    if (t.inicio === t.fim) return "Início e fim não podem ser iguais.";
  }
  if (turnos.length < 2) return null;
  const [a, b] = turnos;
  if (viraDia(a)) return "Só o 2º horário pode passar da meia-noite.";
  if (minutos(b.inicio) <= minutos(a.fim)) return "O 2º horário precisa começar depois do fim do 1º.";
  return null;
}
