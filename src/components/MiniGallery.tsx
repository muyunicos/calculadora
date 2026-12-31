import React, { useEffect, useRef, useState } from 'react';
import { Images, X, ChevronLeft, ChevronRight, Wand2 } from 'lucide-react';
import type { GalleryItem, GalleryPricing } from '../types';
import { abrirVisor, cerrarVisor, metaDeItem, montarColeccion, motorGaleria } from '../core/muGaleria';

interface MiniGalleryProps {
  items: GalleryItem[];
  // Resuelve la imagen (permite rutas relativas a la carpeta de assets del tema).
  resolveImage: (src: string) => string;
  /** Imagen ya resuelta a URL para ítems sin foto propia. */
  defaultImage?: string;
  // Carga el pedido asociado a la foto en la calculadora.
  onUse: (orderCode: string) => void;
  // Precio marketinero (1 plancha vs. máximo) para la foto; null si no se puede calcular.
  // Puede recibir un segundo parámetro con la cantidad de planchas a mostrar.
  getPricing: (orderCode: string, displaySheets?: number) => GalleryPricing | null;
  // Descripcion automatica de la idea ("vinilo · circulares · 5cm"); opcional: si el
  // consumidor no la provee, la tira muestra solo el titulo y el precio.
  describe?: (orderCode: string) => string;
  /** Spec 038 (K): estrella de favorito por item (indice) y borrado (opcionales). */
  favoritos?: Record<number, boolean>;
  onFavorito?: (indice: number, valor: boolean) => void;
  onEliminar?: (indice: number) => void;
}

const fmt = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 2 });
const fmt0 = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 0 });

// Extrae la cantidad de planchas del código v1 (ej: "v1.m11.s201.q25.f2.d0" -> 25)
const extractSheetsFromCode = (code: string): number => {
  const match = code.match(/\.q(\d+)/);
  return match ? parseInt(match[1], 10) : 1;
};

// Bloque de precio "marketinero": precio unitario regular vs. precio de mayorista
const PriceTag: React.FC<{ pricing: GalleryPricing; compact?: boolean }> = ({ pricing, compact }) => {
  const hasDeal = pricing.savingsPct > 0.5;
  if (compact) {
    return (
      <span className="flex items-baseline gap-1 flex-wrap text-[11px]">
        <span className="text-slate-600 font-extrabold">${fmt0(pricing.perUnitBase)}</span>
        <span className="text-slate-500">~</span>
        <span className="text-emerald-600 font-extrabold">${fmt0(pricing.perUnit)}</span>
        <span className="text-slate-500">c/u</span>
      </span>
    );
  }
  return (
    <div className="space-y-3">
      <div className="flex justify-between items-end gap-6">
        <div>
          <div className="text-xs font-bold text-slate-500 mb-2 uppercase">Precio Regular</div>
          <div className="text-lg font-extrabold text-gray-600">${fmt0(pricing.perUnitBase)} c/u</div>
        </div>
        <div className="flex items-end gap-1">
          <div>
            <div className="text-xs font-bold text-slate-500 mb-2 uppercase">Por Mayor*</div>
            <div className="text-lg font-extrabold text-emerald-600">${fmt0(pricing.perUnit)} c/u</div>
          </div>
          {hasDeal && (
            <span className="text-xs font-bold text-white bg-red-500 px-1.5 py-0.5 rounded-full h-fit">
              {pricing.savingsPct.toFixed(0)}% OFF
            </span>
          )}
        </div>
      </div>
      <p className="text-xs text-slate-500">
        * Comprando {pricing.sheets} planchas (~{fmt0(pricing.totalStickers)} u): <strong className="text-slate-700">${fmt0(pricing.total)}</strong>
      </p>
    </div>
  );
};

/**
 * Spec 038 (D6): categoria automatica de un item.
 *
 * `PROMO` la pone el MOTOR (`metaDeItem`) cuando la promo del admin gana; si el
 * consumidor declara otra (`GUARDADO`/`COMPRADO`), se respeta. Una idea comun
 * no lleva etiqueta.
 */
function categoriaDe(it: GalleryItem, promo?: { pct: number } | null): string | undefined {
  const declarada = String(it.categoria || '').trim();
  if (declarada) return declarada;
  // PROMO es automatica: solo si la promo del admin es la que MANDA (no alcanza con que
  // exista; si gana el descuento por cantidad, el item no es PROMO).
  return promo && promo.pct > 0 ? 'PROMO' : undefined;
}

// Mini-galería de ejemplos: una fila de miniaturas con scroll horizontal. Al tocar
// una foto se abre un lightbox para verla en grande, con el precio destacado y un
// botón para personalizar (cargar ese pedido como base). Pensada para el cliente
// que no sabe qué elegir.
const MiniGallery: React.FC<MiniGalleryProps> = ({ items, resolveImage, defaultImage, onUse, getPricing, describe, favoritos, onFavorito, onEliminar }) => {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  // Tira del MOTOR DEL TEMA (spec 019/020): `MU.coleccion` la pinta con el tema del
  // contenedor; sin motor (tema ausente) queda la tira propia de abajo.
  const tiraRef = useRef<HTMLDivElement | null>(null);
  const [motor, setMotor] = useState(false);

  const isOpen = openIndex !== null;
  const visibleItems = items.filter((item) => item.visible !== false);
  const imagenDe = (it: GalleryItem): string => {
    const propia = String(it.image ?? '').trim();
    const src = propia || String(defaultImage ?? '').trim();
    return src ? resolveImage(src) : '';
  };
  const current = isOpen ? (visibleItems[openIndex as number] ?? null) : null;
  const currentPricing = current ? getPricing(current.order, extractSheetsFromCode(current.order)) : null;

  const close = () => setOpenIndex(null);
  const prev = () => setOpenIndex((i) => (i === null ? i : (i - 1 + visibleItems.length) % visibleItems.length));
  const next = () => setOpenIndex((i) => (i === null ? i : (i + 1) % visibleItems.length));

  // Spec 019 (D26): el visor es el MOTOR DEL TEMA cuando esta (`MU.visor`); si no, queda
  // el lightbox propio de abajo (dependencia BLANDA). El motor aporta foco atrapado,
  // teclado, tono, meta con precios y `actualizar`, sin duplicar el motor aca.
  const abrir = (idx: number) => {
    const item = visibleItems[idx];
    if (!item) return;
    const pricing = getPricing(item.order, extractSheetsFromCode(item.order));
    const ok = abrirVisor({
      items: visibleItems.map((it) => {
        const pi = getPricing(it.order, extractSheetsFromCode(it.order));
        const img = imagenDe(it);
        return {
          url: img,
          thumb: img,
          etiqueta: it.title || it.caption || '', 
        // Spec 038 (D6): la categoria del visor sale del MISMO criterio que la tarjeta.
        categoria: categoriaDe(it, pi ? pi.promo : null),
        // Spec 020 (D26): la meta va POR ITEM, asi al navegar cambian tambien el titulo,
        // la descripcion, los precios y el badge (no solo la foto).
        meta: metaDeItem(it, pi, describe ? describe(it.order) : undefined),
        };
      }),
      indice: idx,
      titulo: 'Sugerencias',
      // Spec 038 (D6): el <select> del visor filtra por categoria (Todos + las que existan).
      filtros: 'categoria',
      tono: 'claro',
      tema: 'cotizador',
      meta: metaDeItem(item, pricing, describe ? describe(item.order) : undefined),
      acciones: [
        {
          etiqueta: 'Personalizar',
          onAccion: (i: number) => {
            const elegido = visibleItems[i];
            cerrarVisor();
            if (elegido) onUse(elegido.order);
          },
        },
      ],
    });
    if (!ok) setOpenIndex(idx);
  };

  // Navegación por teclado y bloqueo del scroll de fondo cuando el lightbox está abierto.
  useEffect(() => {
    if (!isOpen || motorGaleria()) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'ArrowRight') next();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, visibleItems.length]);

  // Monta (o re-monta) la tira del motor cuando cambia la lista de ideas.
  const firmaTira = visibleItems.map((it) => [
    it.id, it.image || '', it.title || '', it.caption || '', it.order || '', it.visible === false ? 0 : 1,
  ].join(':')).join('|') + '|' + (defaultImage || '');
  useEffect(() => {
    const el = tiraRef.current;
    if (!el) return;
    const datos = visibleItems.map((it, idx) => {
      const p = getPricing(it.order, extractSheetsFromCode(it.order));
      const img = imagenDe(it);
      return {
        url: img,
        thumb: img,
        etiqueta: it.title || it.caption || '',
        // Spec 038 (D6): categoria de la tarjeta.
        categoria: categoriaDe(it, p ? p.promo : null),
        // Spec 038 (K): estrella de favorito (☆/★) sobre la foto.
        favorito: favoritos ? favoritos[idx] === true : undefined,
        // Spec 038 (K): boton de accion de la tarjeta (la misma que usa el visor).
        acciones: [
          {
            etiqueta: 'Personalizar',
            onAccion: () => onUse(it.order),
          },
        ],
        // Tema `cotizador`: descripcion automatica (material · forma · medida) y el
        // precio por unidades ("500 u x $16.720") en la misma linea.
        descripcion: describe ? describe(it.order) : '',
        unidades: p ? p.totalStickers : undefined,
        // La celda muestra el TOTAL DEL LOTE (no el unitario): el precio tachado es el de
        // comprar 1 sola plancha por unidad y el destacado es el del lote de referencia.
        precio: p
          ? {
              valor: p.total,
              anterior: p.perUnitBase * p.totalStickers,
              // Badge de descuento con el formato de la tabla de ahorro ("-23%").
              // Spec 038 (v6): si manda la PROMO del admin, el badge va en ORO.
              promo: p.savingsPct > 0.5 ? '-' + Math.round(p.savingsPct) + '%' : undefined,
              // Spec 038 (v6): ORO solo cuando la promo del admin es la que MANDA (el
              // descuento efectivo es el de la promo). Si gana la escala, esmeralda.
              promoOro: p.promoManda === true,
            }
          : undefined,
      };
    });
    setMotor(
      montarColeccion(el, {
        items: datos,
        layout: 'fila',
        navegable: true,
        preset: 'tarjeta',
        imagenPorDefecto: defaultImage || '',
        // Spec 038 (K): el boton Personalizar y la estrella van EN la tarjeta.
        slots: { titulo: false, etiqueta: true, categoria: true, descripcion: true, precio: true, acciones: true },
        tamano: { ancho: 168, alto: 150 },
        onAbrir: (i: number) => abrir(i),
        onFavorito: onFavorito ? (i: number, valor: boolean) => onFavorito(i, valor) : undefined,
        onEliminar: onEliminar ? (i: number) => onEliminar(i) : undefined,
      })
    );
    // `firmaTira` es la dependencia REAL: `visibleItems` es un array nuevo en cada render.
  }, [firmaTira]);

  if (visibleItems.length === 0) return null;

  return (
    <div className="cl-card p-4" data-mu-tema="cotizador">
      <div className="flex items-center gap-2">
        <Images className="w-5 h-5 text-blue-600" />
        <h4 className="font-bold text-slate-800 m-0">Sugerencias</h4>
      </div>
      <p className="text-sm text-slate-500 mb-4">Podés elegir una base para personalizar a tu gusto.</p>
      <div ref={tiraRef} className={motor ? 'mu-gal-tira-cotizador' : 'hidden'} />
      <div className={motor ? 'hidden' : 'flex gap-3 overflow-x-auto pb-1 -mx-1 px-1'}>
        {visibleItems.map((item, idx) => {
          const label = item.title || item.caption;
          const displaySheets = extractSheetsFromCode(item.order);
          const pricing = getPricing(item.order, displaySheets);
          return (
            <button
              key={item.id}
              onClick={() => abrir(idx)}
              className="group relative flex-shrink-0 w-32 sm:w-36 rounded-xl overflow-hidden border border-slate-200 bg-white hover:border-blue-400 hover:shadow-md transition-all focus:outline-none focus:ring-2 focus:ring-blue-500 text-left p-0"
              title={label || 'Ver ejemplo'}
            >
              <div className="relative w-full h-28 sm:h-32 bg-slate-100 overflow-hidden">
                <img
                  src={imagenDe(item)}
                  alt={label || 'Ejemplo de sticker'}
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform opacity-0"
                  onLoad={(e) => e.currentTarget.classList.remove('opacity-0')}
                  style={{ transition: 'opacity 0.3s ease-in-out' }}
                />
                {label && (
                  <span className="absolute inset-x-0 bottom-0 bg-black/55 text-white text-[11px] font-semibold leading-tight px-1.5 py-1 line-clamp-2">
                    {label}
                  </span>
                )}
              </div>
              {pricing && (
                <div className="px-2 py-1.5 border-t border-slate-100">
                  <PriceTag pricing={pricing} compact />
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Lightbox / vista expandida */}
      {isOpen && current && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 animate-in fade-in duration-200"
          style={{ zIndex: 2000 }}
          onClick={close}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="relative bg-white rounded-2xl overflow-hidden max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={close}
              className="absolute top-3 right-3 z-10 p-2 bg-black/40 hover:bg-black/60 text-white rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-white cl-button-icon"
              aria-label="Cerrar"
            >
              <X className="w-5 h-5" />
            </button>

            {current.title && (
              <div className="px-5 py-3 border-b border-slate-100 pr-14">
                <h4 className="font-bold text-slate-800 leading-tight">{current.title}</h4>
              </div>
            )}

            <div className="relative bg-slate-900 flex items-center justify-center min-h-[300px]">
              <img
                src={imagenDe(current)}
                alt={current.title || current.caption || 'Ejemplo de sticker'}
                loading="lazy"
                className="max-h-[55vh] w-auto object-contain opacity-0"
                onLoad={(e) => e.currentTarget.classList.remove('opacity-0')}
                style={{ transition: 'opacity 0.3s ease-in-out' }}
              />
              {visibleItems.length > 1 && (
                <>
                  <button
                    onClick={prev}
                    className="absolute left-2 top-1/2 -translate-y-1/2 p-2 bg-black/40 hover:bg-black/60 text-white rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-white cl-button-icon"
                    aria-label="Anterior"
                  >
                    <ChevronLeft className="w-6 h-6" />
                  </button>
                  <button
                    onClick={next}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 bg-black/40 hover:bg-black/60 text-white rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-white cl-button-icon"
                    aria-label="Siguiente"
                  >
                    <ChevronRight className="w-6 h-6" />
                  </button>
                </>
              )}
            </div>

            <div className="p-5 flex flex-col gap-4 border-t border-slate-100 overflow-y-auto">
              {current.caption && <p className="text-sm text-slate-600">{current.caption}</p>}
              <div className="flex flex-col sm:flex-row sm:items-end gap-4">
                <div className="flex-1">
                  {(() => {
                    const displaySheets = extractSheetsFromCode(current.order);
                    const pricing = currentPricing || getPricing(current.order, displaySheets);
                    return pricing && <PriceTag pricing={pricing} />;
                  })()}
                </div>
                <button
                  onClick={() => {
                    onUse(current.order);
                    close();
                  }}
                  className="cl-button-primary-small"
                >
                  <Wand2 className="w-4 h-4" /> Personalizar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MiniGallery;
