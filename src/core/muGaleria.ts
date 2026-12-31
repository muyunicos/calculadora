// --- MOTOR DE GALERIA Y VISOR DEL TEMA (`muyunicos`) ---
// Spec 019 (D26): el motor vive en el tema (`MU.coleccion` = ambito 1, `MU.visor` =
// ambito 2) y los demas repositorios lo CONSUMEN. La calculadora NO duplica el motor:
// dependencia BLANDA (sin tema, `MiniGallery` sigue con su visor propio).

import type { GalleryItem, GalleryPricing } from '../types';

export type MuItem = {
  url: string;
  thumb?: string;
  etiqueta?: string;
  /** Spec 038 (D6): categoria del item (la usa el <select> del visor). */
  categoria?: string;
};
export type MuAccion = { etiqueta: string; clase?: string; onAccion: (indice: number) => void };

export type MuOpcionesVisor = {
  items: MuItem[];
  indice?: number;
  titulo?: string;
  tono?: 'claro' | 'oscuro';
  tema?: string;                                 // spec 020: atajo de presentacion
  contador?: 'auto' | boolean;
  ancho?: 'auto' | 'completo';
  meta?: Record<string, unknown> | null;
  acciones?: MuAccion[];
  /** Spec 038 (D6): campo(s) por los que filtra el <select> del visor (ej. 'categoria'). */
  filtros?: string | string[];
  filtroActivo?: string;
  alCerrar?: () => void;
  /** Spec 038 (D7): renombrar el item desde el titulo del visor (solo cliente). */
  onEditarTitulo?: (indice: number, texto: string) => void;
  /** Aviso al cambiar de item en el visor (el motor lo invoca en cada pintado). */
  alCambiar?: (indice: number) => void;
};

export type MuItemColeccion = {
  url: string;
  thumb?: string;
  etiqueta?: string;
  // Texto de apoyo bajo el titulo (tema `cotizador`: "vinilo · circulares · 5cm").
  descripcion?: string;
  // Precio por UNIDADES: `unidades` + `precio.total` pintan "500 u x $16.720".
  unidades?: number;
  precio?: { valor: number; anterior?: number; total?: number; promo?: string; promoOro?: boolean };
  /** Spec 038 (D6): categoria de la celda (PROMO/GUARDADO/COMPRADO). */
  categoria?: string;
  /** Spec 038 (K): botones de accion de la celda. */
  acciones?: { etiqueta: string; onAccion: (indice: number) => void }[];
  /** Spec 038 (K): estrella de favorito de la celda. */
  favorito?: boolean;
  /** Spec 038 (O): `false` retira el boton de borrar (items que no se pueden quitar). */
  eliminable?: boolean;
};

export type MuOpcionesColeccionAcc = MuOpcionesColeccion & {
  onFavorito?: (indice: number, valor: boolean, item: MuItemColeccion) => void;
  onEliminar?: (indice: number, item: MuItemColeccion) => void;
  /** Spec 038 (O): ventana de confirmacion del borrado (una sola, del motor). */
  confirmar?: (indice: number, item: MuItemColeccion) => boolean;
};

export type MuOpcionesColeccion = {
  items: MuItemColeccion[];
  layout?: 'fila' | 'grilla';
  preset?: string;
  slots?: Record<string, boolean>;
  tamano?: string | { ancho: number; alto: number };
  navegable?: boolean;
  activo?: number;
  /** URL/ruta que usa la celda si el item no trae imagen o la suya falla. */
  imagenPorDefecto?: string;
  onAbrir: (indice: number) => void;
};

/**
 * Monta la TIRA con el motor del tema (`MU.coleccion`, ambito 1). Devuelve false si el
 * motor no esta (dependencia blanda: queda la tira propia del componente).
 */
export function montarColeccion(el: HTMLElement | null, opciones: MuOpcionesColeccionAcc): boolean {
  const mu = motorGaleria();
  if (!el || !mu || typeof mu.coleccion !== 'function') return false;
  el.innerHTML = '';
  mu.coleccion(el, opciones as Record<string, unknown>);
  return true;
}

/** El motor del tema, solo si expone `visor` (dependencia blanda). */
export function motorGaleria(): Window['MU'] | null {
  if (typeof window === 'undefined') return null;
  const mu = window.MU;
  return mu && typeof mu.visor === 'function' ? mu : null;
}

/** Abre el visor del tema. Devuelve false si no hay motor (queda el visor propio). */
export function abrirVisor(opciones: MuOpcionesVisor): boolean {
  const mu = motorGaleria();
  if (!mu || typeof mu.visor !== 'function') return false;
  return mu.visor(opciones as Record<string, unknown>) === true;
}

/** Cierra el visor del tema (si esta abierto). */
export function cerrarVisor(): void {
  const mu = motorGaleria();
  if (mu && typeof mu.cerrar === 'function') mu.cerrar();
}

/** Actualiza el visor abierto (acciones, meta, items) sin cerrarlo. */
export function actualizarVisor(parcial: Record<string, unknown>): boolean {
  const mu = motorGaleria();
  const visor = mu && (mu.visor as unknown as { actualizar?: (p: Record<string, unknown>) => boolean });
  if (!visor || typeof visor.actualizar !== 'function') return false;
  return visor.actualizar(parcial) === true;
}

/**
 * Meta del visor para una foto de la galeria: el precio "marketinero" que ya muestra
 * la tira (regular vs. por mayor + ahorro) y la nota del calculo.
 */
export function metaDeItem(
  // Spec 038 (F6): entrada de solo lectura. `GalleryItem` completo (el caso del
  // cotizador) o el subconjunto que usa el motor (`title`/`caption`, mas `categoria`
  // si el consumidor lo declara): antes se pasaba con `as never` y TS no avisaba
  // si la firma cambiaba.
  item: Pick<GalleryItem, 'title' | 'caption'> & Partial<Pick<GalleryItem, 'categoria'>>,
  pricing: GalleryPricing | null,
  descripcion?: string
): Record<string, unknown> | null {
  const meta: Record<string, unknown> = {};
  if (item.title) meta.titulo = item.title;
  // La descripcion son LINEAS: primero el texto que escribio el admin (si lo hay) y
  // despues la automatica (material · forma · medida). El motor pinta una por entrada.
  const desc = [item.caption, descripcion].filter((d): d is string => !!d);
  if (desc.length) meta.descripcion = desc;
  if (pricing) {
    // Un SOLO precio: el total del lote de referencia, con el tachado del lote comprando
    // de a una plancha. Sin etiquetas "Regular/Por mayor": el tamanio lo da la nota.
    // Spec 038 (D8/v6): el motor de precios ya aplico el mejor de los dos descuentos, asi que el
    // total de la vidriera ES el que se cobra. `promoActiva` marca que hay promo vigente (badge
    // PROMO en oro) aunque el descuento por cantidad sea mayor: no se le quita al cliente.
    const promo = pricing.promoActiva === true || pricing.promoManda === true;
    const pct = Math.max(0, Math.min(100, pricing.savingsPct));
    meta.precios = [
      {
        valor: pricing.total,
        anterior: pricing.perUnitBase * pricing.totalStickers,
      },
    ];
    meta.nota =
      'Comprando ' + pricing.sheets + ' planchas · ' + pricing.totalStickers + ' u';
    if (pct > 0.5) {
      meta.badge = {
        // El texto es siempre -N%: el COLOR (oro/verde) dice si es promo o escala.
        texto: '-' + Math.round(pct) + '%',
        tono: promo ? 'promo' : 'tienda',
      };
    }
  }
  // Spec 038 (D6): categoria automatica. `PROMO` es del motor (gana la promo); el
  // resto lo declara el consumidor (`categoria` del item).
  const badgeMeta = meta.badge as { tono?: string } | undefined;
  const promoActiva = !!badgeMeta && badgeMeta.tono === 'promo';
  const cat = String(item.categoria || '').trim();
  const categoria = promoActiva ? 'PROMO' : cat;
  if (categoria) {
    meta.categoria = categoria;
  }
  return Object.keys(meta).length ? meta : null;
}
