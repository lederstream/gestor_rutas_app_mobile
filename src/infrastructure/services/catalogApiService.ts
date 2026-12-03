import { ExternalProduct, DummyJsonProductsResponse } from '../../domain/models/ExternalProduct';

const API_ENDPOINT = 'https://dummyjson.com/products/category/groceries?limit=15';
const REQUEST_TIMEOUT_MS = 8000;

const LOCALIZED_CATALOG_PRESETS: Array<{
  title: string;
  description: string;
  category: string;
  price: number;
}> = [
  {
    title: 'Bidón de Agua de Mesa 20L',
    description: 'Agua purificada con sello higiénico lista para entrega a domicilio.',
    category: 'Agua',
    price: 16,
  },
  {
    title: 'Pack Agua Sin Gas 15 x 625ml',
    description: 'Paquete sellado ideal para bodegas, oficinas y eventos.',
    category: 'Agua',
    price: 18,
  },
  {
    title: 'Caja de Agua 20L con Caño',
    description: 'Envase desechable práctico para reuniones y oficinas.',
    category: 'Agua',
    price: 22,
  },
  {
    title: 'Recarga Gas GLP 10 kg',
    description: 'Balón doméstico con válvula verificada y entrega directa.',
    category: 'Gas GLP',
    price: 46,
  },
  {
    title: 'Recarga Gas GLP 45 kg',
    description: 'Cilindro comercial para restaurantes, panaderías y negocios.',
    category: 'Gas GLP',
    price: 195,
  },
  {
    title: 'Bolsa de Pan Francés x 30 und',
    description: 'Horneado de madrugada con entrega temprana en ruta.',
    category: 'Panadería',
    price: 10.5,
  },
  {
    title: 'Caja de Pan de Molde Integral x 6',
    description: 'Surtido mayorista de panadería fresca para minimarkets.',
    category: 'Panadería',
    price: 39,
  },
  {
    title: 'Galón de Lejía Concentrada 4L',
    description: 'Desinfectante multiusos de alto rendimiento para hogar y local.',
    category: 'Limpieza',
    price: 14,
  },
  {
    title: 'Detergente Industrial 5 kg',
    description: 'Limpieza profunda para lavanderías, restaurantes y negocios.',
    category: 'Limpieza',
    price: 36,
  },
  {
    title: 'Galón de Jabón Líquido 4L',
    description: 'Fórmula suave con aroma fresco para dispensadores.',
    category: 'Limpieza',
    price: 24,
  },
  {
    title: 'Bidón de Agua Alcalina 20L',
    description: 'Agua purificada de pH balanceado con entrega programada.',
    category: 'Agua',
    price: 20,
  },
  {
    title: 'Limpia Pisos Desinfectante 4L',
    description: 'Aroma lavanda de larga duración para superficies lavables.',
    category: 'Limpieza',
    price: 17.5,
  },
];

export class CatalogApiService {
  /**
   * Consulta el servicio externo en línea con límite de tiempo de 8 segundos
   * y adapta los artículos al surtido local en soles.
   */
  static async fetchRemoteCatalog(): Promise<ExternalProduct[]> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(API_ENDPOINT, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error('No se pudo cargar el catálogo en este momento. Intenta nuevamente.');
      }

      const data: DummyJsonProductsResponse = await response.json();

      if (!data || !Array.isArray(data.products)) {
        throw new Error('No encontramos productos disponibles en este momento.');
      }

      return data.products.slice(0, LOCALIZED_CATALOG_PRESETS.length).map((item, idx) => {
        const preset = LOCALIZED_CATALOG_PRESETS[idx];
        return {
          ...item,
          title: preset.title,
          description: preset.description,
          category: preset.category,
          price: preset.price,
        };
      });
    } catch (error: any) {
      if (error.name === 'AbortError') {
        throw new Error('La conexión tardó demasiado. Verifica tu internet e intenta otra vez.');
      }
      throw new Error(
        'No hay conexión con el almacén en línea. Revisa tu señal e intenta nuevamente.'
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
