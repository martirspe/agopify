import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { DsButtonComponent, DsIconComponent, DsIconName } from '@agopify/ui';
import { environment } from '../../../environments/environment';

type MarketingIntegration = { icon: DsIconName; title: string; text: string };

const TEMPLATE_PREVIEWS = [
  {
    name: 'Selecta',
    slug: 'selecta',
    image: 'selecta.webp',
    alt: 'Portada editorial de Selecta con una colección de perfumería',
  },
  {
    name: 'Clásica',
    slug: 'classic',
    image: 'classic.webp',
    alt: 'Portada de Clásica con un bolso de tela y acceso a productos',
  },
  {
    name: 'Impulso',
    slug: 'stride',
    image: 'stride.webp',
    alt: 'Portada de Impulso con una campaña de moda y calzado',
  },
] as const;

type TemplatePreview = (typeof TEMPLATE_PREVIEWS)[number];

@Component({
  selector: 'app-marketing-features',
  imports: [DsButtonComponent, DsIconComponent],
  templateUrl: './marketing-features.component.html',
  styleUrl: './marketing-features.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingFeaturesComponent {
  readonly templates = TEMPLATE_PREVIEWS;
  readonly templateDemoBaseUrl = environment.templateDemoBaseUrl;
  readonly selectedTemplate = signal<TemplatePreview>(TEMPLATE_PREVIEWS[0]);

  readonly features = [
    {
      title: 'Recomienda con lo que tienes',
      text: 'El agente consulta precios, variantes y stock antes de sugerir un producto.',
    },
    {
      title: 'Retoma el chat cuando haga falta',
      text: 'Al responder desde la bandeja, pausas la IA en esa conversación. Puedes reactivarla cuando termines.',
    },
    {
      title: 'Sigue el pedido desde la consola',
      text: 'Consulta los productos, la entrega y el estado del pago sin buscar el comprobante en otro chat.',
    },
  ];

  readonly integrations: MarketingIntegration[] = [
    {
      icon: 'whatsapp',
      title: 'WhatsApp Business',
      text: 'Atiende consultas de productos y envía el enlace de pago en el mismo chat.',
    },
    {
      icon: 'instagram',
      title: 'Instagram Direct',
      text: 'Responde mensajes de tu cuenta profesional desde la bandeja de Agopify.',
    },
    {
      icon: 'wallet',
      title: 'Mercado Pago',
      text: 'Recibe el dinero de tus ventas en tu propia cuenta.',
    },
    {
      icon: 'package',
      title: 'Magento y WooCommerce',
      text: 'Importa productos a Agopify desde una tienda conectada.',
    },
  ];

  readonly steps = [
    {
      title: 'Carga tu catálogo',
      text: 'Añade productos, variantes, precios y stock.',
    },
    {
      title: 'Conecta tus cuentas',
      text: 'Vincula un canal de venta y tu cuenta de Mercado Pago.',
    },
    {
      title: 'Prueba Ago',
      text: 'Ajusta su estilo y ensaya una conversación antes de activarlo.',
    },
    {
      title: 'Publica tu tienda',
      text: 'Desde Crece, elige una plantilla y configura tus formas de entrega para vender online.',
    },
  ];
}
