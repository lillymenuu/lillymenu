import type { LucideIcon } from "lucide-react";
import {
  Home,
  ShoppingBag,
  Kanban,
  Receipt,
  CalendarCheck,
  FileText,
  Package,
  Gift,
  Boxes,
  PackageX,
  Grid3x3,
  BarChart3,
  Users,
  Award,
  Shuffle,
  PieChart,
  ArrowLeftRight,
  Network,
  Landmark,
  CreditCard,
  Table,
  MessageCircle,
  Radio,
  Building2,
  Bike,
  Badge as BadgeIcon,
  Wallet,
  BookText,
  Ticket,
  Star,
  Settings,
  Headset,
  ScrollText,
  FileBarChart,
  Store,
  UserCheck,
  Layers,
  Tv,
} from "lucide-react";

export type NavItem = {
  menuKey: string | null; // null = sempre visivel (ex.: Avaliacoes, Assinatura)
  label: string;
  icon: LucideIcon;
  href: string; // caminho relativo (sem "/admin"); sem extensao, igual ao PHP
  migrated?: boolean; // true = ja existe como rota Next.js
  opensPos?: true; // abre o overlay do POS em vez de navegar
  novo?: true; // selo vermelho "novo" no menu (funcao recente); fica ate ser removido manualmente
};

export type NavSection = {
  title: string;
  items: NavItem[];
};

export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Acesso rápido",
    items: [
      { menuKey: "dashboard", label: "Dashboard", icon: Home, href: "/dashboard", migrated: true },
    ],
  },
  {
    title: "Dia a dia",
    items: [
      { menuKey: "pdv", label: "Pedidos (PDV)", icon: ShoppingBag, href: "/pdv", opensPos: true },
      { menuKey: "gestor", label: "Gestor de Pedidos", icon: Kanban, href: "/ordermanager", migrated: true },
      { menuKey: "pedidos", label: "Lista de Pedidos", icon: Receipt, href: "/order-list", migrated: true },
      { menuKey: "pedidosAgendados", label: "Agendamentos", icon: CalendarCheck, href: "/scheduled-orders", migrated: true, novo: true },
      { menuKey: "orcamentos", label: "Gerar orçamentos", icon: FileText, href: "/quotes", migrated: true },
      { menuKey: "produtos", label: "Produtos", icon: Package, href: "/produtos", migrated: true },
      { menuKey: "produtos", label: "Complementos", icon: Layers, href: "/product-complement", migrated: true },
      { menuKey: "promo", label: "Promo", icon: Gift, href: "/promotion", migrated: true, novo: true },
      { menuKey: "estoque", label: "Estoque", icon: Boxes, href: "/stock", migrated: true },
      { menuKey: "desperdicios", label: "Desperdícios", icon: PackageX, href: "/desperdicios", migrated: true, novo: true },
      { menuKey: "clientes", label: "Clientes", icon: Grid3x3, href: "/clients", migrated: true },
    ],
  },
  {
    title: "Relatórios",
    items: [
      { menuKey: "relatorios", label: "Vendas", icon: BarChart3, href: "/sales", migrated: true },
      { menuKey: "relatorios", label: "Canais de venda", icon: Store, href: "/saleschannels", migrated: true },
      { menuKey: "relatorios", label: "Relatório de clientes", icon: Users, href: "/clientreports", migrated: true },
      { menuKey: "fidelidade", label: "Fidelidade", icon: Award, href: "/loyaltyreports", migrated: true },
      { menuKey: "crossSellRelatorio", label: "Cross-sell", icon: Shuffle, href: "/crosssellreport", migrated: true, novo: true },
      { menuKey: "modoGarcom", label: "Relatório de garçons", icon: UserCheck, href: "/waiter-report", migrated: true },
    ],
  },
  {
    title: "Financeiro",
    items: [
      { menuKey: "financeiro", label: "Dashboard financeiro", icon: PieChart, href: "/financialdashboard", migrated: true },
      { menuKey: "financeiro", label: "Lançamentos", icon: ArrowLeftRight, href: "/financialtransactions", migrated: true },
      { menuKey: "financeiro", label: "Categorias", icon: Network, href: "/financialcategories", migrated: true },
      { menuKey: "financeiro", label: "Contas", icon: Landmark, href: "/financialaccounts", migrated: true },
      { menuKey: "financeiro", label: "Formas de pagamento", icon: CreditCard, href: "/financialpaymentmethods", migrated: true },
      { menuKey: "financeiro", label: "DRE", icon: Table, href: "/financialdre", migrated: true },
    ],
  },
  {
    title: "NFCe",
    items: [
      { menuKey: "nfce", label: "NFCe", icon: ScrollText, href: "/nfce", migrated: true },
      { menuKey: "nfceReport", label: "Relatório NFC-e", icon: FileBarChart, href: "/nfcereport", migrated: true },
      { menuKey: "nfceReport", label: "Notas emitidas (NFC-e)", icon: FileText, href: "/nfcenotas", migrated: true },
    ],
  },
  {
    title: "Monitorar",
    items: [
      { menuKey: "whatslilly", label: "WhatsLilly", icon: MessageCircle, href: "/whatslilly", migrated: true },
      { menuKey: "listaTransmissao", label: "Lista de Transmissão", icon: Radio, href: "/broadcastlist", migrated: true },
      { menuKey: "midiaIndoor", label: "Mídia Indoor", icon: Tv, href: "/midia-indoor", migrated: true, novo: true },
    ],
  },
  {
    title: "Gerenciar",
    items: [
      { menuKey: "gerenciamento", label: "Gerenciamento", icon: Building2, href: "/superadmin/dashboard" },
      { menuKey: "motoboys", label: "Motoboys", icon: Bike, href: "/motoboys", migrated: true, novo: true },
      { menuKey: "modoGarcom", label: "Modo Garçom", icon: BadgeIcon, href: "/waitermode", migrated: true, novo: true },
      { menuKey: "controleCaixa", label: "Controle de caixa", icon: Wallet, href: "/cashcontrol", migrated: true },
      { menuKey: "controleFiado", label: "Controle de fiado", icon: BookText, href: "/storecredittracking", migrated: true },
      { menuKey: "cupons", label: "Cupons", icon: Ticket, href: "/coupons", migrated: true },
      { menuKey: null, label: "Avaliações", icon: Star, href: "/avaliacoes", migrated: true },
      { menuKey: "assinatura", label: "Assinatura", icon: CreditCard, href: "/plan-details", migrated: true },
      { menuKey: "configuracoes", label: "Configurações", icon: Settings, href: "/settings", migrated: true },
      { menuKey: null, label: "Suporte", icon: Headset, href: "/suporte", migrated: true },
    ],
  },
];

/** Lista achatada de todas as paginas visiveis para o admin, para a busca global do Dashboard. */
export function getSearchablePages(menu: Record<string, boolean>): NavItem[] {
  return NAV_SECTIONS.flatMap((section) =>
    section.items.filter((item) => item.menuKey === null || menu[item.menuKey])
  );
}
