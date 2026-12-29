import type { CampaignSimulation, MarketingDashboard, MarketingComparison, WhatsAppMessageMetrics, WhatsAppTemplateCatalog } from '../../core/api/marketing-api.service';

export function qualityInsights(catalog: WhatsAppTemplateCatalog) {
  const low = catalog.templates.filter(template =>
    template.category === 'MARKETING' && template.quality_score?.score === 'RED',
  );
  return low.length
    ? `Plantillas de Marketing con calidad baja · ${low.length}. Revisa su contenido y la frecuencia de contacto antes de reutilizarlas.`
    : null;
}

export function segmentInsights(report: MarketingDashboard) {
  const insights: string[] = [];
  for (const row of report.items) {
    if (!row.dimensionKey || row.orders < 10 || row.conversions >= row.orders) continue;
    insights.push(`Segmento ${row.name || row.dimensionKey} · ${row.conversions} de ${row.orders} pedidos pagados en ${row.currency}. Revisa los pedidos pendientes de este segmento.`);
  }
  return insights;
}

export function comparePeriods(report: MarketingComparison) {
  return report.current.flatMap(current => {
    const previous = report.previous.find(row => row.currency === current.currency);
    if (!previous || previous.orders < 10 || current.orders < 10) return [];
    return [{ current, previous }];
  });
}

export function senderInsights(report: WhatsAppMessageMetrics): string[] {
  const insights: string[] = [];
  if (report.withoutReceipt > 0) {
    insights.push(`Mensajes aceptados sin acuse · ${report.withoutReceipt} de ${report.accepted}. Revisa la recepción de eventos del emisor antes de evaluar su entrega.`);
  }
  if (report.failed > 0) {
    insights.push(`Mensajes con fallo confirmado · ${report.failed}. Consulta sus estados en Conversaciones para revisar los casos afectados.`);
  }
  if (report.delivered > 0 && report.read === 0) {
    insights.push(`Mensajes entregados sin lectura confirmada · ${report.delivered}. Espera acuses adicionales antes de comparar la lectura.`);
  }
  if (report.delivered > 0 && report.repliedDelivered === 0 && report.buttonDelivered === 0) {
    insights.push(`Entre ${report.delivered} mensajes entregados, hay cero respuestas vinculadas. Revisa si el texto y el botón indican con claridad qué puede hacer el destinatario.`);
  }
  return insights;
}

export function dashboardInsights(report: MarketingDashboard): string[] {
  const insights: string[] = [];
  const orders = report.totals.reduce((total, row) => total + row.orders, 0);
  const conversions = report.totals.reduce((total, row) => total + row.conversions, 0);
  if (orders > conversions) {
    insights.push(`Pedidos atribuidos sin conversión pagada · ${orders - conversions} de ${orders}. Revisa su estado por origen en el periodo seleccionado.`);
  }
  const adjusted = report.totals.filter(({ refundedCents }) => refundedCents > 0);
  if (adjusted.length) {
    insights.push(`Hay ajustes por reembolsos o contracargos en ${adjusted.map(({ currency }) => currency).join(', ')}. Usa los ingresos netos al comparar los resultados por origen y moneda.`);
  }
  if (report.simulations.blocked > 0) {
    insights.push(`Simulaciones de campaña bloqueadas · ${report.simulations.blocked}. Abre el historial de campaña para revisar sus motivos.`);
  }
  return insights;
}

export function simulationInsights(report: CampaignSimulation): string[] {
  const insights: string[] = [];
  if (report.cost.exceedsBudget) {
    insights.push('El coste estimado supera el presupuesto del borrador. Revisa la audiencia y el límite de gasto antes de repetir la simulación.');
  }
  const frequency = report.audience?.excludedByFrequency ?? 0;
  if (frequency > 0) {
    insights.push(`Exclusiones por frecuencia en la simulación · ${frequency}. Revisa el intervalo entre contactos y la fecha prevista.`);
  }
  return insights;
}
